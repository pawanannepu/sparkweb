import path from "node:path";
import { db, resolveLiveDeploymentBySubdomain } from "@spark/db";
import { type NextRequest, NextResponse } from "next/server";
import { getArtifactStore, getHostingAdapter, getPlatformHostnames } from "@/lib/publishing";

export const dynamic = "force-dynamic";

function buildSecurityHeaders(relativePath: string, contentType: string): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "SAMEORIGIN");

  if (relativePath.startsWith("assets/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (relativePath === "index.html") {
    headers.set("Cache-Control", "no-cache");
  } else {
    headers.set("Cache-Control", "public, max-age=300");
  }

  return headers;
}

/** Branded page for a subdomain with no live deployment; served on the isolated site origin. */
function buildUnpublishedSiteHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Site not found · sparkweb</title>
  </head>
  <body style="margin:0;background:#e9e3d6;color:#17181c;font-family:Georgia,'Times New Roman',serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;">
    <main style="max-width:480px;">
      <svg width="40" height="40" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#17181c"/><path d="M2 40c10-3 20-3 30 0s20 3 30 0v4a30 30 0 0 1-60 0Z" fill="#2a429c"/><path d="M33 14v26" stroke="#ede6d8" stroke-width="2"/><path d="M34 16l13 22H34Z" fill="#d6432c"/><path d="M32 20l-10 18h10Z" fill="#d6432c" opacity=".8"/><path d="M20 40h26l-4 5H24Z" fill="#ede6d8"/></svg>
      <p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;letter-spacing:0.24em;text-transform:uppercase;color:#b8361f;margin:22px 0 8px;">404 · Lost at sea</p>
      <h1 style="font-size:40px;font-weight:400;line-height:1.05;margin:0 0 14px;">Site not found or unpublished</h1>
      <p style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#4a4a4f;margin:0;">Nothing is moored at this address. The site may have been unpublished, or the link may be mistyped.</p>
      <p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#55555a;margin:28px 0 0;">Built with sparkweb</p>
    </main>
  </body>
</html>`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ subdomain: string; path?: string[] }> }
) {
  const { subdomain, path: pathSegments } = await params;
  const normalizedSubdomain = subdomain.toLowerCase().trim();

  // Enforce origin isolation: direct hits on builder origin redirect to subdomain origin (AC-8)
  const rawHost = (req.headers.get("host") || "").toLowerCase().trim();
  const hostWithoutPort = rawHost.replace(/:\d+$/, "");
  if (hostWithoutPort === "localhost" || hostWithoutPort === "127.0.0.1") {
    const portMatch = /:(\d+)$/.exec(rawHost);
    const portSuffix = portMatch ? `:${portMatch[1]}` : "";
    const restPath = pathSegments && pathSegments.length > 0 ? `/${pathSegments.join("/")}` : "/";
    const isolatedUrl = `http://${normalizedSubdomain}.localhost${portSuffix}${restPath}${req.nextUrl.search}`;
    return NextResponse.redirect(isolatedUrl, 307);
  }

  const hostingAdapter = getHostingAdapter();
  const artifactStore = getArtifactStore();

  const candidateHosts = [hostWithoutPort, ...getPlatformHostnames(normalizedSubdomain)];
  let route = null;
  for (const candidate of candidateHosts) {
    if (!candidate) continue;
    route = await hostingAdapter.getRoute(candidate);
    if (route) break;
  }

  if (!route) {
    const dbFallback = await resolveLiveDeploymentBySubdomain(db, normalizedSubdomain);
    if (dbFallback) {
      route = {
        deploymentId: dbFallback.deploymentId,
        projectId: dbFallback.projectId,
        artifactKey: dbFallback.artifactKey,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  if (!route) {
    return new NextResponse(buildUnpublishedSiteHtml(), {
      status: 404,
      headers: buildSecurityHeaders("index.html", "text/html; charset=utf-8"),
    });
  }

  const rawSegments = pathSegments ?? [];
  if (rawSegments.some((seg) => seg === ".." || seg === "." || seg.includes("\0"))) {
    return new NextResponse("Not found", {
      status: 404,
      headers: buildSecurityHeaders("index.html", "text/plain; charset=utf-8"),
    });
  }

  const requestedPath = rawSegments.length > 0 ? rawSegments.join("/") : "index.html";
  const prefix = route.artifactKey.replace(/\/+$/, "");

  const directAsset = await artifactStore.getObject(`${prefix}/${requestedPath}`);
  if (directAsset) {
    return new NextResponse(Buffer.from(directAsset.body), {
      status: 200,
      headers: buildSecurityHeaders(requestedPath, directAsset.contentType),
    });
  }

  // SPA fallback to index.html only for extensionless client-side routes (AC-8)
  const hasFileExtension = path.posix.extname(requestedPath) !== "";
  if (!hasFileExtension) {
    const indexAsset = await artifactStore.getObject(`${prefix}/index.html`);
    if (indexAsset) {
      return new NextResponse(Buffer.from(indexAsset.body), {
        status: 200,
        headers: buildSecurityHeaders("index.html", "text/html; charset=utf-8"),
      });
    }
  }

  return new NextResponse("Not found", {
    status: 404,
    headers: buildSecurityHeaders("index.html", "text/plain; charset=utf-8"),
  });
}
