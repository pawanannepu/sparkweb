import type { DatabaseClient } from "@spark/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_PROJECT_ID,
  DEMO_USER,
  ensureDemoProject,
  ensureDemoUser,
  getCurrentUser,
  parseCookieValue,
  SESSION_COOKIE_NAME,
  sanitizeNextRedirectPath,
} from "./auth";

describe("auth and session helpers", () => {
  const mockSelect = vi.fn();
  const mockInsert = vi.fn();

  const mockDb = {
    select: mockSelect,
    insert: mockInsert,
  } as unknown as DatabaseClient;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates and retrieves demo user when database does not have one", async () => {
    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    mockInsert.mockReturnValueOnce({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([DEMO_USER]),
      }),
    });

    const user = await ensureDemoUser(mockDb);

    expect(user.id).toBe(DEMO_USER.id);
    expect(user.email).toBe(DEMO_USER.email);
    expect(user.name).toBe(DEMO_USER.name);
  });

  it("returns existing demo user if already present in database", async () => {
    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([DEMO_USER]),
        }),
      }),
    });

    const user = await ensureDemoUser(mockDb);

    expect(user.id).toBe(DEMO_USER.id);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("creates demo project when missing in database", async () => {
    const createdProject = {
      id: DEMO_PROJECT_ID,
      userId: DEMO_USER.id,
      name: "Demo Application",
      slug: "demo-application",
    };

    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    mockInsert.mockReturnValueOnce({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([createdProject]),
      }),
    });

    const project = await ensureDemoProject(DEMO_USER.id, mockDb);

    expect(project.id).toBe(DEMO_PROJECT_ID);
    expect(project.userId).toBe(DEMO_USER.id);
    expect(project.name).toBe("Demo Application");
  });

  it("getCurrentUser returns null when neither session cookie nor x-user-id header is provided", async () => {
    const req = new Request("http://localhost:3000/api/test");

    const user = await getCurrentUser(req, mockDb);

    expect(user).toBeNull();
  });

  it("getCurrentUser resolves user from valid session cookie", async () => {
    const sessionUser = {
      id: "11111111-1111-4111-8111-111111111111",
      email: "oauth@example.com",
      name: "OAuth Creator",
      image: "https://example.com/avatar.png",
      expires: new Date(Date.now() + 60_000),
    };

    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([sessionUser]),
          }),
        }),
      }),
    });

    const req = new Request("http://localhost:3000/api/test", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=valid-session-token-123` },
    });

    const user = await getCurrentUser(req, mockDb);

    expect(user).toEqual({
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name,
      image: sessionUser.image,
    });
  });

  it("getCurrentUser ignores an x-user-id header and never looks the id up", async () => {
    const req = new Request("http://localhost:3000/api/test", {
      headers: { "x-user-id": "22222222-2222-4222-8222-222222222222" },
    });

    const user = await getCurrentUser(req, mockDb);

    expect(user).toBeNull();
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("getCurrentUser ignores x-user-id even alongside a session cookie", async () => {
    const sessionUser = {
      id: "11111111-1111-4111-8111-111111111111",
      email: "owner@example.com",
      name: null,
      image: null,
      expires: new Date(Date.now() + 60_000),
    };
    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([sessionUser]),
          }),
        }),
      }),
    });

    const req = new Request("http://localhost:3000/api/test", {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=valid-session-token-123`,
        "x-user-id": "22222222-2222-4222-8222-222222222222",
      },
    });

    const user = await getCurrentUser(req, mockDb);
    expect(user?.id).toBe(sessionUser.id);
  });

  it("sanitizes redirect paths to prevent open redirects", () => {
    expect(sanitizeNextRedirectPath("/projects")).toBe("/projects");
    expect(sanitizeNextRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextRedirectPath("/studio?prompt=hello")).toBe("/studio?prompt=hello");
    expect(sanitizeNextRedirectPath("https://evil.com")).toBe("/dashboard");
    expect(sanitizeNextRedirectPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeNextRedirectPath(null)).toBe("/dashboard");
  });

  it("rejects redirect paths that URL parsing turns into another origin", () => {
    for (const attack of [
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "/\\evil.com",
      "/\\/evil.com",
      "/%09/evil.com/..",
      " //evil.com",
    ]) {
      const result = sanitizeNextRedirectPath(attack);
      expect(new URL(result, "https://app.example").origin).toBe("https://app.example");
    }
    expect(sanitizeNextRedirectPath("/\t/evil.com")).toBe("/dashboard");
    expect(sanitizeNextRedirectPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeNextRedirectPath("/projects/abc?tab=code#files")).toBe(
      "/projects/abc?tab=code#files"
    );
  });

  it("parses cookie values cleanly", () => {
    expect(parseCookieValue("foo=bar; sparkweb_session=abc%20123; x=1", SESSION_COOKIE_NAME)).toBe(
      "abc 123"
    );
    expect(parseCookieValue(null, SESSION_COOKIE_NAME)).toBeNull();
  });
});
