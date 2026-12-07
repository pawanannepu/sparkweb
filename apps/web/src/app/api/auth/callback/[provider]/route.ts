import { db, upsertOAuthUserAccount } from "@spark/db";
import { NextResponse } from "next/server";
import {
  attachSessionCookie,
  createUserSession,
  ensureUserHasStarterProject,
  parseCookieValue,
} from "@/lib/auth";
import {
  exchangeOAuthCodeForProfile,
  isOAuthProvider,
  OAUTH_STATE_COOKIE_NAME,
  resolveRequestOrigin,
  verifySignedOAuthState,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: rawProvider } = await params;
  const provider = rawProvider.toLowerCase().trim();
  const origin = resolveRequestOrigin(req);

  const clearStateCookie = (response: NextResponse) => {
    response.cookies.set(OAUTH_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
    });
    return response;
  };

  if (!isOAuthProvider(provider)) {
    return clearStateCookie(
      NextResponse.redirect(new URL("/signin?error=unsupported_provider", origin))
    );
  }

  const reqUrl = new URL(req.url);
  const oauthError = reqUrl.searchParams.get("error");
  if (oauthError) {
    const errUrl = new URL("/signin", origin);
    errUrl.searchParams.set("error", oauthError);
    return clearStateCookie(NextResponse.redirect(errUrl));
  }

  const code = reqUrl.searchParams.get("code");
  const returnedState = reqUrl.searchParams.get("state");
  const stateCookie = parseCookieValue(req.headers.get("cookie"), OAUTH_STATE_COOKIE_NAME);

  const stateCheck = verifySignedOAuthState(stateCookie, returnedState, provider);
  if (!stateCheck.valid || !code) {
    const errUrl = new URL("/signin", origin);
    errUrl.searchParams.set("error", stateCheck.valid ? "missing_code" : stateCheck.reason);
    return clearStateCookie(NextResponse.redirect(errUrl));
  }

  try {
    const profile = await exchangeOAuthCodeForProfile(provider, code, origin);
    const user = await upsertOAuthUserAccount(db, {
      provider: profile.provider,
      providerAccountId: profile.providerAccountId,
      email: profile.email,
      name: profile.name,
      image: profile.image,
      accessToken: profile.accessToken,
      refreshToken: profile.refreshToken,
      expiresAt: profile.expiresAt,
      tokenType: profile.tokenType,
      scope: profile.scope,
      idToken: profile.idToken,
    });

    await ensureUserHasStarterProject(user.id, db);
    const session = await createUserSession(user.id, db);

    const response = NextResponse.redirect(new URL(stateCheck.next, origin));
    attachSessionCookie(response, session.sessionToken, session.expires);
    return clearStateCookie(response);
  } catch (err) {
    console.error(`OAuth callback error (${provider}):`, err);
    const errUrl = new URL("/signin", origin);
    errUrl.searchParams.set("error", "oauth_callback_failed");
    return clearStateCookie(NextResponse.redirect(errUrl));
  }
}
