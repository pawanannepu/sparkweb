import path from "node:path";
import { db, getPublishedTemplateBySlug } from "@spark/db";
import { type NextRequest, NextResponse } from "next/server";
import { getArtifactStore } from "@/lib/publishing";
import {
  extractTemplatePreviewSubdomain,
  resolveBuilderOrigin,
  resolveTemplatePreviewUrl,
} from "@/lib/templates/origin";
import { getTemplateArtifactPrefix } from "@/lib/templates/preview-builder";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";

export const dynamic = "force-dynamic";

function buildTemplatePreviewHeaders(options: {
  relativePath: string;
  contentType: string;
  builderOrigin: string;
}): Headers {
  const headers = new Headers();
  headers.set("Content-Type", options.contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // The template gallery is cross-origin isolated (COEP credentialless) so its live sandbox can
  // run WebContainers; a framed document there must opt in to COEP too or the browser blocks it.
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Content-Security-Policy", `frame-ancestors 'self' ${options.builderOrigin}`);

  if (options.relativePath.startsWith("assets/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (options.relativePath === "index.html") {
    headers.set("Cache-Control", "no-cache");
  } else {
    headers.set("Cache-Control", "public, max-age=300");
  }

  return headers;
}

function buildUnavailablePreviewHtml(slug: string): string {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, "");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview Unavailable</title>
  </head>
  <body style="margin:0;background:#0b1220;color:#ece4d3;font-family:Georgia,'Times New Roman',serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center;">
    <div style="max-width:420px;">
      <svg width="40" height="40" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#17181c"/><path d="M2 40c10-3 20-3 30 0s20 3 30 0v4a30 30 0 0 1-60 0Z" fill="#2a429c"/><path d="M33 14v26" stroke="#ede6d8" stroke-width="2"/><path d="M34 16l13 22H34Z" fill="#d6432c"/><path d="M32 20l-10 18h10Z" fill="#d6432c" opacity=".8"/><path d="M20 40h26l-4 5H24Z" fill="#ede6d8"/></svg>
      <p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:rgba(236,228,211,0.55);margin:18px 0 10px;">Harbour · preview still at sea</p>
      <h1 style="font-size:26px;font-weight:400;line-height:1.15;margin:0 0 10px;">Template preview bundle is not built yet</h1>
      <p style="font-family:system-ui,sans-serif;font-size:13px;line-height:1.6;color:rgba(236,228,211,0.7);margin:0;">Use Build Preview Now or Launch Live Sandbox in the modal controls.</p>
    </div>
    <script>
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          protocol: "sparkweb:bridge:v1",
          type: "TEMPLATE_PREVIEW_UNAVAILABLE",
          source: "sparkweb:sandbox",
          payload: { slug: "${safeSlug}" },
          timestamp: Date.now()
        }, "*");
      }
    </script>
  </body>
</html>`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string; path?: string[] }> }
) {
  const { slug, path: pathSegments } = await params;
  const normalizedSlug = slug.toLowerCase().trim();

  const hostHeader = req.headers.get("host");
  const forwardedHost = req.headers.get("x-forwarded-host");
  const forwardedProto = req.headers.get("x-forwarded-proto");
  const isolatedSlug = extractTemplatePreviewSubdomain(forwardedHost || hostHeader);

  if (!isolatedSlug || isolatedSlug !== normalizedSlug) {
    const restPath = pathSegments && pathSegments.length > 0 ? `/${pathSegments.join("/")}` : "/";
    const isolatedOrigin = resolveTemplatePreviewUrl(normalizedSlug, {
      requestHost: hostHeader,
      forwardedHost,
      forwardedProto,
    });
    return NextResponse.redirect(new URL(`${restPath}${req.nextUrl.search}`, isolatedOrigin), 307);
  }

  const builderOrigin = resolveBuilderOrigin({
    requestHost: hostHeader,
    forwardedHost,
    forwardedProto,
  });

  await ensureCuratedTemplatesSeeded(db);

  const template = await getPublishedTemplateBySlug(db, {
    slug: normalizedSlug,
    includeFiles: false,
  });

  if (!template) {
    return new NextResponse(buildUnavailablePreviewHtml(normalizedSlug), {
      status: 404,
      headers: buildTemplatePreviewHeaders({
        relativePath: "index.html",
        contentType: "text/html; charset=utf-8",
        builderOrigin,
      }),
    });
  }

  const rawSegments = pathSegments ?? [];
  if (rawSegments.some((seg) => seg === ".." || seg === "." || seg.includes("\0"))) {
    return new NextResponse("Not found", {
      status: 404,
      headers: buildTemplatePreviewHeaders({
        relativePath: "index.html",
        contentType: "text/plain; charset=utf-8",
        builderOrigin,
      }),
    });
  }

  const artifactStore = getArtifactStore();
  const artifactKey =
    template.previewArtifactKey ??
    getTemplateArtifactPrefix(template.slug, template.sourceChecksum);
  const prefix = artifactKey.replace(/\/+$/, "");

  const requestedPath = rawSegments.length > 0 ? rawSegments.join("/") : "index.html";
  const directAsset = await artifactStore.getObject(`${prefix}/${requestedPath}`);

  if (directAsset) {
    return new NextResponse(Buffer.from(directAsset.body), {
      status: 200,
      headers: buildTemplatePreviewHeaders({
        relativePath: requestedPath,
        contentType: directAsset.contentType,
        builderOrigin,
      }),
    });
  }

  const hasFileExtension = path.posix.extname(requestedPath) !== "";
  if (!hasFileExtension) {
    const indexAsset = await artifactStore.getObject(`${prefix}/index.html`);
    if (indexAsset) {
      return new NextResponse(Buffer.from(indexAsset.body), {
        status: 200,
        headers: buildTemplatePreviewHeaders({
          relativePath: "index.html",
          contentType: "text/html; charset=utf-8",
          builderOrigin,
        }),
      });
    }
  }

  return new NextResponse(buildUnavailablePreviewHtml(normalizedSlug), {
    status: 404,
    headers: buildTemplatePreviewHeaders({
      relativePath: "index.html",
      contentType: "text/html; charset=utf-8",
      builderOrigin,
    }),
  });
}
