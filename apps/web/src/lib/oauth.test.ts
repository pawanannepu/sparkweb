import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOAuthAuthorizationUrl,
  createSignedOAuthState,
  getAvailableAuthProviders,
  verifySignedOAuthState,
} from "./oauth";

describe("oauth state signing and authorization urls", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates and verifies signed OAuth state cookies", () => {
    const { state, cookieValue } = createSignedOAuthState({
      provider: "github",
      next: "/studio?prompt=crm",
    });

    const valid = verifySignedOAuthState(cookieValue, state, "github");
    expect(valid).toEqual({ valid: true, next: "/studio?prompt=crm" });

    const wrongProvider = verifySignedOAuthState(cookieValue, state, "google");
    expect(wrongProvider).toEqual({ valid: false, reason: "provider_mismatch" });

    const wrongState = verifySignedOAuthState(cookieValue, "tampered", "github");
    expect(wrongState).toEqual({ valid: false, reason: "state_mismatch" });
  });

  it("detects configured OAuth providers and builds authorization URLs", () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "gh-client-123");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-secret-456");
    vi.stubEnv("GOOGLE_CLIENT_ID", "google-client-123");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret-456");

    const providers = getAvailableAuthProviders();
    expect(providers.github).toBe(true);
    expect(providers.google).toBe(true);
    expect(providers.demo).toBe(false);

    vi.stubEnv("ENABLE_DEMO_AUTH", "true");
    expect(getAvailableAuthProviders().demo).toBe(true);

    const ghUrl = new URL(buildOAuthAuthorizationUrl("github", "http://localhost:3000", "st-1"));
    expect(ghUrl.origin).toBe("https://github.com");
    expect(ghUrl.searchParams.get("client_id")).toBe("gh-client-123");
    expect(ghUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/callback/github"
    );

    const googleUrl = new URL(
      buildOAuthAuthorizationUrl("google", "http://localhost:3000", "st-2")
    );
    expect(googleUrl.origin).toBe("https://accounts.google.com");
    expect(googleUrl.searchParams.get("client_id")).toBe("google-client-123");
    expect(googleUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/callback/google"
    );
  });
});
