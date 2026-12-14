/**
 * Kept apart from auth.ts so proxy.ts can name the cookie without bundling the database client.
 *
 * In production the `__Host-` prefix makes the browser refuse the cookie unless it is
 * Secure, host-only (no Domain) and scoped to `/`, so no subdomain can set or shadow it.
 */
export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-sparkweb_session" : "sparkweb_session";
