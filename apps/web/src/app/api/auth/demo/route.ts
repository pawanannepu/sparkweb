import { db } from "@spark/db";
import { NextResponse } from "next/server";
import {
  attachSessionCookie,
  createUserSession,
  ensureDemoProject,
  ensureDemoUser,
  sanitizeNextRedirectPath,
} from "@/lib/auth";
import { getAvailableAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!getAvailableAuthProviders().demo) {
    return NextResponse.json(
      { error: "Demo authentication is disabled when OAuth providers are active." },
      { status: 403 }
    );
  }

  let nextPath = "/dashboard";
  try {
    const body = (await req.json().catch(() => ({}))) as { next?: string };
    nextPath = sanitizeNextRedirectPath(body.next, "/dashboard");
  } catch {
    nextPath = "/dashboard";
  }

  try {
    const user = await ensureDemoUser(db);
    await ensureDemoProject(user.id, db);
    const session = await createUserSession(user.id, db);

    const response = NextResponse.json({
      user,
      redirectUrl: nextPath,
    });
    return attachSessionCookie(response, session.sessionToken, session.expires);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start demo session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
