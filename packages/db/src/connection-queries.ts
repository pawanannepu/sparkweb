import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import { decryptApiKey, encryptApiKey } from "./crypto";
import { ForbiddenError, NotFoundError } from "./errors";
import type { DatabaseClient } from "./queries";
import { projectConnections } from "./schema/project-connections";
import { projects } from "./schema/projects";

export async function assertProjectOwner(
  db: DatabaseClient,
  params: { projectId: string; userId: string }
): Promise<void> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, params.projectId), eq(projects.userId, params.userId)))
    .limit(1);
  if (rows.length > 0) return;
  const exists = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .limit(1);
  if (exists.length === 0) throw new NotFoundError(`Project ${params.projectId} not found`);
  throw new ForbiddenError("You do not have access to this project");
}

export async function saveProjectConnection(
  db: DatabaseClient,
  params: { projectId: string; provider: string; configJson: string; hint: string },
  masterKeyInput?: string
): Promise<void> {
  const encrypted = encryptApiKey(params.configJson, masterKeyInput);
  const values = {
    provider: params.provider,
    encryptedConfig: encrypted.encryptedKey,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    hint: params.hint,
    updatedAt: new Date(),
  };
  await db
    .insert(projectConnections)
    .values({ projectId: params.projectId, ...values })
    .onConflictDoUpdate({ target: projectConnections.projectId, set: values });
}

export async function getProjectConnection(
  db: DatabaseClient,
  projectId: string,
  masterKeyInput?: string
): Promise<{ provider: string; hint: string; configJson: string } | null> {
  const rows = await db
    .select()
    .from(projectConnections)
    .where(eq(projectConnections.projectId, projectId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    provider: row.provider,
    hint: row.hint,
    configJson: decryptApiKey(
      { encryptedKey: row.encryptedConfig, iv: row.iv, authTag: row.authTag },
      masterKeyInput
    ),
  };
}

export async function deleteProjectConnection(
  db: DatabaseClient,
  projectId: string
): Promise<void> {
  await db.delete(projectConnections).where(eq(projectConnections.projectId, projectId));
}

/** Opens one short lived connection to prove the credentials work. */
export async function pingPostgres(connectionString: string): Promise<void> {
  const url = new URL(connectionString);
  url.searchParams.delete("channel_binding");
  url.searchParams.set("sslmode", "require");
  const client = postgres(url.toString(), { max: 1, connect_timeout: 15, prepare: false });
  try {
    await client`select 1`;
  } finally {
    await client.end({ timeout: 5 });
  }
}
