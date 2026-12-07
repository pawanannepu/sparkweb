export function extractTemplatePreviewSubdomain(hostHeader: string | null): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.toLowerCase().trim().replace(/:\d+$/, "");

  if (hostname.endsWith(".localhost")) {
    const sub = hostname.slice(0, -".localhost".length);
    if (sub.startsWith("tpl-") && sub.length > 4 && !sub.includes(".")) {
      return sub.slice(4);
    }
    return null;
  }

  const platformHost = (process.env.PLATFORM_DOMAIN || "sparkapps.dev")
    .toLowerCase()
    .trim()
    .replace(/:\d+$/, "");

  if (
    platformHost !== "localhost" &&
    platformHost !== "127.0.0.1" &&
    hostname.endsWith(`.${platformHost}`)
  ) {
    const sub = hostname.slice(0, -(platformHost.length + 1));
    if (sub.startsWith("tpl-") && sub.length > 4 && !sub.includes(".")) {
      return sub.slice(4);
    }
  }

  return null;
}

function stripTemplateSubdomainPrefix(host: string): string {
  const lower = host.toLowerCase().trim();
  const portMatch = /:(\d+)$/.exec(lower);
  const portSuffix = portMatch ? `:${portMatch[1]}` : "";
  const hostname = lower.replace(/:\d+$/, "");

  if (hostname === "127.0.0.1") {
    return `localhost${portSuffix}`;
  }

  // Builder-owned isolated origins: tpl-<slug> (templates) and spv-<id> (instant previews)
  const tplMatch = /^(?:tpl|spv)-[a-z0-9-]+\.(.+)$/.exec(hostname);
  if (tplMatch?.[1]) {
    const parent = tplMatch[1] === "127.0.0.1" ? "localhost" : tplMatch[1];
    return `${parent}${portSuffix}`;
  }

  return `${hostname}${portSuffix}`;
}

export interface OriginDerivationContext {
  requestHost?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
}

function resolveBaseHost(ctx?: OriginDerivationContext): string {
  const rawHost = ctx?.forwardedHost?.split(",")[0]?.trim() || ctx?.requestHost?.trim();
  if (rawHost) {
    return stripTemplateSubdomainPrefix(rawHost);
  }

  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      return stripTemplateSubdomainPrefix(new URL(process.env.NEXT_PUBLIC_APP_URL).host);
    } catch {
      // Fall through to PLATFORM_DOMAIN
    }
  }

  const platformDomain = process.env.PLATFORM_DOMAIN?.trim();
  if (platformDomain) {
    return stripTemplateSubdomainPrefix(platformDomain);
  }

  return "localhost:3000";
}

function resolveProtocol(host: string, forwardedProto?: string | null): "http" | "https" {
  const cleanProto = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  if (cleanProto === "http" || cleanProto === "https") {
    return cleanProto;
  }
  const hostname = host.replace(/:\d+$/, "");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1") {
    return "http";
  }
  return "https";
}

export function resolveTemplatePreviewUrl(slug: string, ctx?: OriginDerivationContext): string {
  return resolveIsolatedOrigin(`tpl-${slug}`, ctx);
}

/** Origin `<protocol>://<label>.<builder host>` used to sandbox untrusted app code. */
export function resolveIsolatedOrigin(label: string, ctx?: OriginDerivationContext): string {
  const baseHost = resolveBaseHost(ctx);
  const protocol = resolveProtocol(baseHost, ctx?.forwardedProto);
  return `${protocol}://${label}.${baseHost}`;
}

/** Returns the label after `prefix` when the host is `<prefix><label>.<localhost|platform>`. */
export function extractIsolatedLabel(hostHeader: string | null, prefix: string): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.toLowerCase().trim().replace(/:\d+$/, "");
  const platformHost = (process.env.PLATFORM_DOMAIN || "sparkapps.dev")
    .toLowerCase()
    .trim()
    .replace(/:\d+$/, "");
  const parents = [".localhost"];
  if (platformHost !== "localhost" && platformHost !== "127.0.0.1")
    parents.push(`.${platformHost}`);
  for (const parent of parents) {
    if (!hostname.endsWith(parent)) continue;
    const sub = hostname.slice(0, -parent.length);
    if (sub.startsWith(prefix) && sub.length > prefix.length && !sub.includes(".")) {
      return sub.slice(prefix.length);
    }
  }
  return null;
}

/**
 * Every origin the builder may be served from for this request: the configured app URL
 * plus the host the isolated preview origin was derived from (e.g. 127.0.0.1 or a LAN IP
 * in development). Used for `frame-ancestors`.
 */
export function resolveBuilderOrigins(ctx?: OriginDerivationContext): string[] {
  const baseHost = resolveBaseHost(ctx);
  const derived = `${resolveProtocol(baseHost, ctx?.forwardedProto)}://${baseHost}`;
  return [...new Set([resolveBuilderOrigin(ctx), derived])];
}

export function resolveBuilderOrigin(ctx?: OriginDerivationContext): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      return new URL(process.env.NEXT_PUBLIC_APP_URL).origin;
    } catch {
      // Fall back to header derivation
    }
  }

  const baseHost = resolveBaseHost(ctx);
  const protocol = resolveProtocol(baseHost, ctx?.forwardedProto);
  return `${protocol}://${baseHost}`;
}
