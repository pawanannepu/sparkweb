import { db, getUserPreferences, upsertUserPreferences } from "@spark/db";
import { UpdateUserPreferencesBodySchema, type UserPreferencesDto } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const prefs = await getUserPreferences(db, user.id);
    const payload: UserPreferencesDto = { utilityModel: prefs.utilityModel };
    return NextResponse.json(payload);
  } catch (err) {
    console.error("Failed to load preferences:", err);
    return NextResponse.json({ error: "Failed to load preferences" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = UpdateUserPreferencesBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preferences payload" },
      { status: 400 }
    );
  }

  try {
    const saved = await upsertUserPreferences(db, {
      userId: user.id,
      utilityModel: parsed.data.utilityModel,
    });
    const payload: UserPreferencesDto = { utilityModel: saved.utilityModel };
    return NextResponse.json(payload);
  } catch (err) {
    console.error("Failed to save preferences:", err);
    return NextResponse.json({ error: "Failed to save preferences" }, { status: 500 });
  }
}
