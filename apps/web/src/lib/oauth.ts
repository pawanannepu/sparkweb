import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sanitizeNextRedirectPath } from "./auth";

export const OAUTH_PROVIDERS = ["github", "google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const OAUTH_STATE_COOKIE_NAME = "sparkweb_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const DEV_STATE_SECRET = "sparkweb-local-oauth-state-secret-do-not-use-in-prod";

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface AvailableAuthProviders {
  github: boolean;
  google: boolean;
  demo: boolean;
}

export interface OAuthUserProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  name: string | null;
  image: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
  tokenType: string | null;
  scope: string | null;
  idToken: string | null;
}

interface SignedStatePayload {
  state: string;
  provider: OAuthProvider;
  next: string;
  exp: number;
}

export function isOAuthProvider(value: string): value is OAuthProvider {
  return value === "github" || value === "google";
}

function getStateSigningSecret(): string {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.SPARK_ENCRYPTION_KEY?.trim() ||
    process.env.GITHUB_CLIENT_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV !== "production") {
    return DEV_STATE_SECRET;
  }
  throw new Error("AUTH_SECRET or SPARK_ENCRYPTION_KEY must be set in production for OAuth state.");
}

export function getOAuthCredentials(provider: OAuthProvider): OAuthCredentials | null {
  if (provider === "github") {
    const clientId = (process.env.GITHUB_CLIENT_ID || process.env.AUTH_GITHUB_ID || "").trim();
    const clientSecret = (
      process.env.GITHUB_CLIENT_SECRET ||
      process.env.AUTH_GITHUB_SECRET ||
      ""
    ).trim();
    if (clientId && clientSecret) {
      return { clientId, clientSecret };
    }
    return null;
  }

  const clientId = (process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || "").trim();
  const clientSecret = (
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.AUTH_GOOGLE_SECRET ||
    ""
  ).trim();
  if (clientId && clientSecret) {
    return { clientId, clientSecret };
  }
  return null;
}

export function getAvailableAuthProviders(): AvailableAuthProviders {
  const github = getOAuthCredentials("github") !== null;
  const google = getOAuthCredentials("google") !== null;
  const demoExplicit = process.env.ENABLE_DEMO_AUTH === "true";
  const demoFallback =
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_DEMO_AUTH !== "false" &&
    !github &&
    !google;

  return {
    github,
    google,
    demo: demoExplicit || demoFallback,
  };
}

export function resolveRequestOrigin(req: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      return new URL(process.env.NEXT_PUBLIC_APP_URL).origin;
    } catch {
      // Fall back to request headers
    }
  }

  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim() || new URL(req.url).host;
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol =
    forwardedProto ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");

  return `${protocol}://${host}`;
}

export function createSignedOAuthState(params: { provider: OAuthProvider; next?: string | null }): {
  state: string;
  cookieValue: string;
} {
  const state = randomBytes(24).toString("hex");
  const payload: SignedStatePayload = {
    state,
    provider: params.provider,
    next: sanitizeNextRedirectPath(params.next, "/dashboard"),
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getStateSigningSecret()).update(encoded).digest("base64url");
  return {
    state,
    cookieValue: `${encoded}.${sig}`,
  };
}

export function verifySignedOAuthState(
  cookieValue: string | null,
  returnedState: string | null,
  expectedProvider: OAuthProvider
): { valid: true; next: string } | { valid: false; reason: string } {
  if (!cookieValue || !returnedState) {
    return { valid: false, reason: "missing_state" };
  }

  const dotIdx = cookieValue.indexOf(".");
  if (dotIdx <= 0) {
    return { valid: false, reason: "malformed_state" };
  }

  const encoded = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  const expectedSig = createHmac("sha256", getStateSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: "invalid_signature" };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedStatePayload;

    if (parsed.exp < Date.now()) {
      return { valid: false, reason: "expired_state" };
    }
    if (parsed.provider !== expectedProvider) {
      return { valid: false, reason: "provider_mismatch" };
    }

    const returnedBuf = Buffer.from(returnedState, "utf8");
    const storedBuf = Buffer.from(parsed.state, "utf8");
    if (returnedBuf.length !== storedBuf.length || !timingSafeEqual(returnedBuf, storedBuf)) {
      return { valid: false, reason: "state_mismatch" };
    }

    return {
      valid: true,
      next: sanitizeNextRedirectPath(parsed.next, "/dashboard"),
    };
  } catch {
    return { valid: false, reason: "invalid_payload" };
  }
}

export function buildOAuthAuthorizationUrl(
  provider: OAuthProvider,
  origin: string,
  state: string
): string {
  const credentials = getOAuthCredentials(provider);
  if (!credentials) {
    throw new Error(`OAuth credentials not configured for ${provider}`);
  }

  const redirectUri = `${origin}/api/auth/callback/${provider}`;

  if (provider === "github") {
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", credentials.clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", "read:user user:email");
    url.searchParams.set("state", state);
    return url.toString();
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", credentials.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeOAuthCodeForProfile(
  provider: OAuthProvider,
  code: string,
  origin: string
): Promise<OAuthUserProfile> {
  const credentials = getOAuthCredentials(provider);
  if (!credentials) {
    throw new Error(`OAuth credentials not configured for ${provider}`);
  }

  const redirectUri = `${origin}/api/auth/callback/${provider}`;

  if (provider === "github") {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      throw new Error(`GitHub token exchange failed (${tokenRes.status})`);
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      token_type?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || "Missing GitHub access token"
      );
    }

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "sparkweb-oauth",
      },
    });

    if (!userRes.ok) {
      throw new Error(`GitHub profile fetch failed (${userRes.status})`);
    }

    const ghUser = (await userRes.json()) as {
      id: number;
      login: string;
      name?: string | null;
      email?: string | null;
      avatar_url?: string | null;
    };

    let resolvedEmail = ghUser.email?.trim() || null;
    if (!resolvedEmail) {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "sparkweb-oauth",
        },
      });
      if (emailsRes.ok) {
        const emails = (await emailsRes.json()) as Array<{
          email: string;
          primary: boolean;
          verified: boolean;
        }>;
        const primaryVerified = emails.find((e) => e.primary && e.verified);
        const anyVerified = emails.find((e) => e.verified);
        resolvedEmail = primaryVerified?.email || anyVerified?.email || emails[0]?.email || null;
      }
    }

    if (!resolvedEmail) {
      resolvedEmail = `${ghUser.id}+${ghUser.login}@users.noreply.github.com`;
    }

    return {
      provider: "github",
      providerAccountId: String(ghUser.id),
      email: resolvedEmail,
      name: ghUser.name?.trim() || ghUser.login,
      image: ghUser.avatar_url || null,
      accessToken: tokenData.access_token,
      refreshToken: null,
      expiresAt: null,
      tokenType: tokenData.token_type || "bearer",
      scope: tokenData.scope || null,
      idToken: null,
    };
  }

  // Google OAuth
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      code,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed (${tokenRes.status})`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
    scope?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || "Missing Google access token"
    );
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
    },
  });

  if (!userRes.ok) {
    throw new Error(`Google profile fetch failed (${userRes.status})`);
  }

  const googleUser = (await userRes.json()) as {
    id?: string;
    email?: string;
    name?: string | null;
    picture?: string | null;
  };

  if (!googleUser.id || !googleUser.email) {
    throw new Error("Google account did not return an ID and email address");
  }

  return {
    provider: "google",
    providerAccountId: googleUser.id,
    email: googleUser.email,
    name: googleUser.name ?? null,
    image: googleUser.picture ?? null,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token ?? null,
    expiresAt:
      typeof tokenData.expires_in === "number"
        ? Math.floor(Date.now() / 1000) + tokenData.expires_in
        : null,
    tokenType: tokenData.token_type ?? "Bearer",
    scope: tokenData.scope ?? null,
    idToken: tokenData.id_token ?? null,
  };
}
