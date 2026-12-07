import { db, deleteUserApiKey, getUserApiKeys, saveUserApiKey } from "@spark/db";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveAppMasterEncryptionKey } from "@/lib/ai-provider";
import { getCurrentUser } from "@/lib/auth";
import { VERCEL_KEY_PROVIDER } from "@/lib/publishing/publish-target";
import { createVercelClient, VercelApiError } from "@/lib/publishing/vercel-client";

export const dynamic = "force-dynamic";

const connectSchema = z.object({ token: z.string().trim().min(10).max(512) });

export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const keys = await getUserApiKeys(db, { userId: user.id });
  const stored = keys.find((key) => key.provider === VERCEL_KEY_PROVIDER);
  return NextResponse.json({ connected: Boolean(stored), keyHint: stored?.keyHint ?? null });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = connectSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Paste your Vercel access token" }, { status: 400 });
  }

  try {
    const account = await createVercelClient(parsed.data.token).getUser();
    const saved = await saveUserApiKey(
      db,
      { userId: user.id, provider: VERCEL_KEY_PROVIDER, rawKey: parsed.data.token },
      resolveAppMasterEncryptionKey()
    );
    return NextResponse.json({
      connected: true,
      keyHint: saved.keyHint,
      username: account.username,
    });
  } catch (err) {
    if (err instanceof VercelApiError) {
      return NextResponse.json(
        { error: `Vercel rejected the token: ${err.message}` },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Could not reach Vercel" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await deleteUserApiKey(db, { userId: user.id, provider: VERCEL_KEY_PROVIDER });
  return NextResponse.json({ connected: false, keyHint: null });
}
