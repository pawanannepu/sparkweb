/**
 * Full document navigation, for when a client-side router push would carry over too much:
 * - entering /projects/*, so the cross-origin isolation headers (COOP/COEP) apply
 * - after signing in or out, because the router cache holds pages as the previous visitor saw
 *   them (`/` is static when signed out and redirects to /dashboard when signed in)
 */
export function hardNavigate(url: string): void {
  window.location.assign(url);
}
