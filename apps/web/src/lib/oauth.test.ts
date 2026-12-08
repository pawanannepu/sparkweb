import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOAuthAuthorizationUrl,
  createSignedOAuthState,
  exchangeOAuthCodeForProfile,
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

  it("does not sign OAuth state with an OAuth client secret in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("SPARK_ENCRYPTION_KEY", "");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-secret-456");
    expect(() => createSignedOAuthState({ provider: "github" })).toThrow(/AUTH_SECRET/);
  });
});

describe("OAuth profile email verification", () => {
  function jsonResponse(body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  function stubFetch(routes: Record<string, unknown>) {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const match = Object.keys(routes).find((prefix) => url.startsWith(prefix));
      if (!match) throw new Error(`unexpected fetch ${url}`);
      return jsonResponse(routes[match]);
    });
    vi.stubGlobal("fetch", fetchMock);
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function stubGithubCredentials() {
    vi.stubEnv("GITHUB_CLIENT_ID", "gh-client");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-secret");
  }

  it("GitHub ignores the unverified profile email and falls back to the noreply address", async () => {
    stubGithubCredentials();
    stubFetch({
      "https://github.com/login/oauth/access_token": { access_token: "gho_x" },
      "https://api.github.com/user/emails": [
        { email: "victim@example.com", primary: true, verified: false },
      ],
      "https://api.github.com/user": {
        id: 42,
        login: "attacker",
        email: "victim@example.com",
      },
    });

    const profile = await exchangeOAuthCodeForProfile("github", "code", "http://localhost:3000");

    expect(profile.email).toBe("42+attacker@users.noreply.github.com");
    expect(profile.emailVerified).toBe(false);
    expect(profile).not.toHaveProperty("accessToken");
  });

  it("GitHub uses the verified primary email", async () => {
    stubGithubCredentials();
    stubFetch({
      "https://github.com/login/oauth/access_token": { access_token: "gho_x" },
      "https://api.github.com/user/emails": [
        { email: "old@example.com", primary: false, verified: true },
        { email: "me@example.com", primary: true, verified: true },
      ],
      "https://api.github.com/user": { id: 7, login: "me" },
    });

    const profile = await exchangeOAuthCodeForProfile("github", "code", "http://localhost:3000");

    expect(profile.email).toBe("me@example.com");
    expect(profile.emailVerified).toBe(true);
  });

  it("Google rejects accounts whose email is not verified", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "g-client");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "g-secret");
    stubFetch({
      "https://oauth2.googleapis.com/token": { access_token: "ya29.x" },
      "https://www.googleapis.com/oauth2/v2/userinfo": {
        id: "1",
        email: "victim@example.com",
        verified_email: false,
      },
    });

    await expect(
      exchangeOAuthCodeForProfile("google", "code", "http://localhost:3000")
    ).rejects.toThrow(/not verified/);
  });

  it("Google accepts verified emails and returns no provider tokens", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "g-client");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "g-secret");
    stubFetch({
      "https://oauth2.googleapis.com/token": {
        access_token: "ya29.x",
        refresh_token: "1//r",
        id_token: "eyJ",
      },
      "https://www.googleapis.com/oauth2/v2/userinfo": {
        id: "1",
        email: "me@example.com",
        verified_email: true,
      },
    });

    const profile = await exchangeOAuthCodeForProfile("google", "code", "http://localhost:3000");

    expect(profile.emailVerified).toBe(true);
    expect(JSON.stringify(profile)).not.toMatch(/ya29|1\/\/r|eyJ/);
  });
});
