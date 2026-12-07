import { NextResponse } from "next/server";
import {
  buildOAuthAuthorizationUrl,
  createSignedOAuthState,
  getOAuthCredentials,
  isOAuthProvider,
  OAUTH_STATE_COOKIE_NAME,
  resolveRequestOrigin,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: rawProvider } = await params;
  const provider = rawProvider.toLowerCase().trim();

  if (!isOAuthProvider(provider)) {
    return NextResponse.redirect(new URL("/signin?error=unsupported_provider", req.url));
  }

  const origin = resolveRequestOrigin(req);
  const credentials = getOAuthCredentials(provider);
  if (!credentials) {
    const fallbackUrl = new URL("/signin", origin);
    fallbackUrl.searchParams.set("error", "provider_not_configured");
    fallbackUrl.searchParams.set("provider", provider);
    return NextResponse.redirect(fallbackUrl);
  }

  const reqUrl = new URL(req.url);
  const requestHost =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim() ||
    reqUrl.host;
  const canonicalHost = new URL(origin).host;

  if (requestHost !== canonicalHost) {
    return NextResponse.redirect(`${origin}${reqUrl.pathname}${reqUrl.search}`);
  }

  const nextPath = reqUrl.searchParams.get("next");
  const { state, cookieValue } = createSignedOAuthState({ provider, next: nextPath });
  const authorizeUrl = buildOAuthAuthorizationUrl(provider, origin, state);

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 10 * 60,
  });
  return response;
}
