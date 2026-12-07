import { assertProjectOwner, db, deleteProjectConnection, saveProjectConnection } from "@spark/db";
import { describeConnection, parseDatabaseConnection, toAppEnv } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { resolveAppMasterEncryptionKey } from "@/lib/ai-provider";
import { getCurrentUser } from "@/lib/auth";
import { verifyDatabaseConnection } from "@/lib/connections/verify";
import { loadDatabaseConnection } from "@/lib/publishing/publish-target";
import { handlePublishingRouteError } from "@/lib/publishing/serializers";
import { isValidUuid } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function authorize(req: NextRequest, { params }: Context) {
  const { id: projectId } = await params;
  const user = await getCurrentUser(req);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!isValidUuid(projectId)) {
    return { error: NextResponse.json({ error: "Invalid project ID" }, { status: 400 }) };
  }
  try {
    await assertProjectOwner(db, { projectId, userId: user.id });
  } catch (err) {
    return { error: handlePublishingRouteError(err, "Failed to load project") };
  }
  return { projectId };
}

/** `env` goes only to the project owner, whose browser runs the preview. */
export async function GET(req: NextRequest, context: Context) {
  const auth = await authorize(req, context);
  if (auth.error) return auth.error;

  const config = await loadDatabaseConnection(db, auth.projectId);
  return NextResponse.json(
    {
      connection: config ? { provider: config.provider, hint: describeConnection(config) } : null,
      env: config ? toAppEnv(config) : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest, context: Context) {
  const auth = await authorize(req, context);
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as {
    provider?: unknown;
    fields?: unknown;
  } | null;
  const parsed = parseDatabaseConnection(body?.provider, body?.fields);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const verified = await verifyDatabaseConnection(parsed.config);
  if (!verified.ok) return NextResponse.json({ error: verified.error }, { status: 422 });

  const { provider, ...fields } = parsed.config;
  const hint = describeConnection(parsed.config);
  await saveProjectConnection(
    db,
    { projectId: auth.projectId, provider, hint, configJson: JSON.stringify(fields) },
    resolveAppMasterEncryptionKey()
  );
  return NextResponse.json({ connection: { provider, hint }, env: toAppEnv(parsed.config) });
}

export async function DELETE(req: NextRequest, context: Context) {
  const auth = await authorize(req, context);
  if (auth.error) return auth.error;

  await deleteProjectConnection(db, auth.projectId);
  return NextResponse.json({ connection: null, env: null });
}
