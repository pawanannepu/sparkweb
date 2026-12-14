import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/session-cookie";
import {
  extractIsolatedLabel,
  extractTemplatePreviewSubdomain,
  resolveTemplatePreviewUrl,
} from "@/lib/templates/origin";

/** Host label prefix of instant-preview origins (mirrors lib/instant-preview/keys.ts). */
const INSTANT_PREVIEW_PREFIX = "spv-";

function getPlatformHost(): string {
  return (process.env.PLATFORM_DOMAIN || "sparkapps.dev").toLowerCase().trim().replace(/:\d+$/, "");
}

/**
 * Headers for the builder origin only. Isolated preview and published-site hosts return
 * earlier and set their own (they must stay frameable by the builder). The CSP leaves
 * scripts unrestricted because WebContainers and Monaco need blob workers and eval, but it
 * stops clickjacking, <base> hijacking, plugins and off-site form posts.
 */
export const BUILDER_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy":
    "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

export function extractPublishedSubdomain(hostHeader: string | null): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.toLowerCase().trim().replace(/:\d+$/, "");

  if (hostname.endsWith(".localhost")) {
    const sub = hostname.slice(0, -".localhost".length);
    if (sub && !sub.includes(".") && !sub.startsWith("tpl-") && !sub.startsWith("spv-")) {
      return sub;
    }
  }

  const platformHost = getPlatformHost();
  if (
    platformHost !== "localhost" &&
    platformHost !== "127.0.0.1" &&
    hostname.endsWith(`.${platformHost}`)
  ) {
    const sub = hostname.slice(0, -(platformHost.length + 1));
    if (
      sub &&
      !sub.includes(".") &&
      !sub.startsWith("tpl-") &&
      !sub.startsWith("spv-") &&
      sub !== "www" &&
      sub !== "api" &&
      sub !== "app"
    ) {
      return sub;
    }
  }

  return null;
}

export function proxy(request: NextRequest) {
  const hostHeader = request.headers.get("host");
  const templateSlug = extractTemplatePreviewSubdomain(hostHeader);

  if (templateSlug) {
    const rewriteUrl = request.nextUrl.clone();
    const targetPath = request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname;
    rewriteUrl.pathname = `/preview/templates/${templateSlug}${targetPath}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  const instantPreviewId = extractIsolatedLabel(hostHeader, INSTANT_PREVIEW_PREFIX);
  if (instantPreviewId) {
    const rewriteUrl = request.nextUrl.clone();
    const targetPath = request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname;
    rewriteUrl.pathname = `/preview/instant/${instantPreviewId}${targetPath}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  if (request.nextUrl.pathname.startsWith("/preview/templates/")) {
    const segments = request.nextUrl.pathname.split("/").filter(Boolean);
    const targetSlug = segments[2];
    if (targetSlug) {
      const restPath = segments.length > 3 ? `/${segments.slice(3).join("/")}` : "/";
      const isolatedOrigin = resolveTemplatePreviewUrl(targetSlug, {
        requestHost: hostHeader,
        forwardedHost: request.headers.get("x-forwarded-host"),
        forwardedProto: request.headers.get("x-forwarded-proto"),
      });
      return NextResponse.redirect(
        new URL(`${restPath}${request.nextUrl.search}`, isolatedOrigin),
        307
      );
    }
  }

  const subdomain = extractPublishedSubdomain(hostHeader);

  if (subdomain) {
    const rewriteUrl = request.nextUrl.clone();
    const targetPath = request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname;
    rewriteUrl.pathname = `/live/${subdomain}${targetPath}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  // Redirect direct /live/[subdomain] hits on builder origin to isolated subdomain origin (AC-8)
  if (request.nextUrl.pathname.startsWith("/live/")) {
    const segments = request.nextUrl.pathname.split("/").filter(Boolean);
    const targetSubdomain = segments[1];
    if (targetSubdomain) {
      const restPath = segments.length > 2 ? `/${segments.slice(2).join("/")}` : "/";
      const currentHost = (hostHeader || "localhost:3000").toLowerCase().trim();
      const portMatch = /:(\d+)$/.exec(currentHost);
      const portSuffix = portMatch ? `:${portMatch[1]}` : "";
      const platformDomain = process.env.PLATFORM_DOMAIN || `localhost${portSuffix}`;
      const protocol = platformDomain.includes("localhost") ? "http" : "https";
      const isolatedOrigin = `${protocol}://${targetSubdomain}.${platformDomain}`;
      return NextResponse.redirect(
        new URL(`${restPath}${request.nextUrl.search}`, isolatedOrigin),
        307
      );
    }
  }

  // The landing page is prerendered and cannot look up the session. The cookie is only a hint
  // here: /dashboard does the real check and sends an expired session to /signin.
  if (request.nextUrl.pathname === "/" && request.cookies.get(SESSION_COOKIE_NAME)?.value) {
    return NextResponse.redirect(new URL("/dashboard", request.url), 307);
  }

  const response = NextResponse.next();
  for (const [name, value] of Object.entries(BUILDER_SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/image).*)"],
};
