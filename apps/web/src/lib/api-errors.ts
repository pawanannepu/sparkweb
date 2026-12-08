import { NextResponse } from "next/server";

/**
 * A 500 response that never echoes the underlying error to the client: database, driver
 * and crypto messages can reveal schema, hostnames or configuration. The detail goes to
 * the server log instead.
 */
export function internalServerError(publicMessage: string, err: unknown): NextResponse {
  console.error(`[api] ${publicMessage}:`, err);
  return NextResponse.json({ error: publicMessage }, { status: 500 });
}
