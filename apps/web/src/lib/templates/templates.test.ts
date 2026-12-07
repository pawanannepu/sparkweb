import { type DatabaseClient, TEMPLATE_CURATOR_USER, ValidationError } from "@spark/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import {
  extractTemplatePreviewSubdomain,
  resolveBuilderOrigin,
  resolveTemplatePreviewUrl,
} from "./origin";
import {
  RateLimitError,
  resetTemplateRateLimitState,
  runWithCreationIdempotencyAndRateLimit,
} from "./rate-limit";

describe("template origin, curator guard, and idempotency rate limiting", () => {
  beforeEach(() => {
    resetTemplateRateLimitState();
    vi.unstubAllEnvs();
  });

  it("extracts tpl-<slug> subdomains and normalizes 127.0.0.1 preview URLs", () => {
    expect(extractTemplatePreviewSubdomain("tpl-saas-landing.localhost:3000")).toBe("saas-landing");
    expect(extractTemplatePreviewSubdomain("my-app.localhost:3000")).toBeNull();

    vi.stubEnv("PLATFORM_DOMAIN", "sparkapps.dev");
    expect(extractTemplatePreviewSubdomain("tpl-booking-system.sparkapps.dev")).toBe(
      "booking-system"
    );

    expect(resolveTemplatePreviewUrl("saas-landing", { requestHost: "127.0.0.1:3000" })).toBe(
      "http://tpl-saas-landing.localhost:3000"
    );

    expect(
      resolveBuilderOrigin({
        requestHost: "tpl-saas-landing.localhost:3000",
      })
    ).toBe("http://localhost:3000");
  });

  it("rejects TEMPLATE_CURATOR_USER impersonation via x-user-id header", async () => {
    const mockDb = {
      select: vi.fn(),
      insert: vi.fn(),
    } as unknown as DatabaseClient;

    const req = new Request("http://localhost:3000/api/projects", {
      headers: { "x-user-id": TEMPLATE_CURATOR_USER.id },
    });

    const user = await getCurrentUser(req, mockDb);
    expect(user).toBeNull();
  });

  it("coalesces concurrent Idempotency-Key requests and enforces 10/60s sliding window", async () => {
    let execCount = 0;
    const execute = async () => {
      execCount++;
      await new Promise((r) => setTimeout(r, 15));
      return { id: `proj-${execCount}` };
    };

    const [first, second] = await Promise.all([
      runWithCreationIdempotencyAndRateLimit({
        userId: "user-1",
        route: "POST:/api/templates/[slug]/remix",
        slug: "saas-landing",
        rawIdempotencyKey: "same-key-1",
        execute,
      }),
      runWithCreationIdempotencyAndRateLimit({
        userId: "user-1",
        route: "POST:/api/templates/[slug]/remix",
        slug: "saas-landing",
        rawIdempotencyKey: "same-key-1",
        execute,
      }),
    ]);

    expect(execCount).toBe(1);
    expect(first).toEqual({ id: "proj-1" });
    expect(second).toEqual({ id: "proj-1" });

    // 9 more distinct creations succeed (total 10 in window), 11th hits 429
    for (let i = 0; i < 9; i++) {
      await runWithCreationIdempotencyAndRateLimit({
        userId: "user-1",
        route: "POST:/api/projects",
        slug: "blank",
        rawIdempotencyKey: `key-${i}`,
        execute: async () => ({ id: `blank-${i}` }),
      });
    }

    await expect(
      runWithCreationIdempotencyAndRateLimit({
        userId: "user-1",
        route: "POST:/api/projects",
        slug: "blank",
        rawIdempotencyKey: "key-overflow",
        execute: async () => ({ id: "overflow" }),
      })
    ).rejects.toThrow(RateLimitError);

    await expect(
      runWithCreationIdempotencyAndRateLimit({
        userId: "user-1",
        route: "POST:/api/projects",
        slug: "blank",
        rawIdempotencyKey: "   ",
        execute: async () => ({ id: "invalid" }),
      })
    ).rejects.toThrow(ValidationError);
  });
});
