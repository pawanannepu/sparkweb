/**
 * Full document navigation. Used when entering /projects/* so the cross-origin isolation
 * headers (COOP/COEP) apply; a client-side router push would keep the old document.
 */
export function hardNavigate(url: string): void {
  window.location.assign(url);
}
