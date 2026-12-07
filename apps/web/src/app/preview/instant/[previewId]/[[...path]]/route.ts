import path from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import {
  INSTANT_PREVIEW_PREFIX,
  INSTANT_PREVIEW_STATUS_FILE,
  injectRouteSync,
  instantPreviewStoragePrefix,
  isValidInstantPreviewId,
  resolveInstantPreviewUrl,
} from "@/lib/instant-preview";
import { getArtifactStore } from "@/lib/publishing";
import { extractIsolatedLabel, resolveBuilderOrigins } from "@/lib/templates/origin";

export const dynamic = "force-dynamic";

function previewHeaders(
  relativePath: string,
  contentType: string,
  builderOrigins: string
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // The builder page is cross-origin isolated (COEP credentialless), so the framed document
  // must opt in as well, and its resources must be embeddable cross-origin.
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Content-Security-Policy", `frame-ancestors 'self' ${builderOrigins}`);
  // Content-addressed: a preview id never changes content, so everything is immutable.
  headers.set(
    "Cache-Control",
    relativePath === "index.html" ? "private, no-cache" : "private, max-age=31536000, immutable"
  );
  return headers;
}

/** HTML documents get the builder's address-bar sync script. */
function htmlResponse(body: Uint8Array, relativePath: string, builderOrigin: string): NextResponse {
  const html = injectRouteSync(new TextDecoder().decode(body));
  return new NextResponse(html, {
    status: 200,
    headers: previewHeaders(relativePath, "text/html; charset=utf-8", builderOrigin),
  });
}

function notFound(builderOrigin: string): NextResponse {
  return new NextResponse("Preview not found", {
    status: 404,
    headers: previewHeaders("index.html", "text/plain; charset=utf-8", builderOrigin),
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ previewId: string; path?: string[] }> }
) {
  const { previewId: rawId, path: segments } = await params;
  const previewId = rawId.toLowerCase();
  const ctx = {
    requestHost: req.headers.get("host"),
    forwardedHost: req.headers.get("x-forwarded-host"),
    forwardedProto: req.headers.get("x-forwarded-proto"),
  };
  const builderOrigin = resolveBuilderOrigins(ctx).join(" ");

  if (!isValidInstantPreviewId(previewId)) return notFound(builderOrigin);

  // App code must only ever run on its own isolated origin, never the builder's.
  const hostLabel = extractIsolatedLabel(
    ctx.forwardedHost || ctx.requestHost,
    INSTANT_PREVIEW_PREFIX
  );
  if (hostLabel !== previewId) {
    const rest = segments && segments.length > 0 ? `/${segments.join("/")}` : "/";
    return NextResponse.redirect(
      new URL(`${rest}${req.nextUrl.search}`, resolveInstantPreviewUrl(previewId, ctx)),
      307
    );
  }

  const rawSegments = segments ?? [];
  if (
    rawSegments.some((seg) => seg === ".." || seg === "." || seg.includes("\0")) ||
    rawSegments[0] === INSTANT_PREVIEW_STATUS_FILE
  ) {
    return notFound(builderOrigin);
  }

  const store = getArtifactStore();
  const prefix = instantPreviewStoragePrefix(previewId);
  const requestedPath = rawSegments.length > 0 ? rawSegments.join("/") : "index.html";

  const asset = await store.getObject(`${prefix}/${requestedPath}`);
  if (asset && requestedPath.endsWith(".html")) {
    return htmlResponse(asset.body, requestedPath, builderOrigin);
  }
  if (asset) {
    return new NextResponse(Buffer.from(asset.body), {
      status: 200,
      headers: previewHeaders(requestedPath, asset.contentType, builderOrigin),
    });
  }

  // Client-side routes fall back to the SPA shell.
  if (path.posix.extname(requestedPath) === "") {
    const index = await store.getObject(`${prefix}/index.html`);
    if (index) return htmlResponse(index.body, "index.html", builderOrigin);
  }
  return notFound(builderOrigin);
}
