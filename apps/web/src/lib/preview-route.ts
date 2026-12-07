/** Joins an app route onto a preview base URL, refusing to leave the preview's origin. */
export function resolveAppRoute(baseUrl: string, route: string): string {
  try {
    const base = new URL(baseUrl);
    const target = new URL(route || "/", base);
    return target.origin === base.origin ? target.toString() : base.toString();
  } catch {
    return baseUrl;
  }
}

/** Normalizes what a user typed in the address bar into a path ("about" → "/about"). */
export function normalizeAddressBarPath(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "/";
  if (trimmed.startsWith("#") || trimmed.startsWith("?")) return `/${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) {
    // A pasted full URL keeps only its path, query and hash.
    try {
      const url = new URL(trimmed);
      return `${url.pathname}${url.search}${url.hash}` || "/";
    } catch {
      return "/";
    }
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}
