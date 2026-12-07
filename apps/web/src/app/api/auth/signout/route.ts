import { db } from "@spark/db";
import { NextResponse } from "next/server";
import { clearSessionCookie, revokeRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await revokeRequestSession(req, db);
  } catch {
    // Still clear cookie even if session record was already removed
  }

  const response = NextResponse.json({ ok: true });
  return clearSessionCookie(response);
}
