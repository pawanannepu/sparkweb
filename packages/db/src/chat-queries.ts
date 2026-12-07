import { and, eq } from "drizzle-orm";
import { NotFoundError } from "./errors";
import type { DatabaseClient } from "./queries";
import { projects, promptThreads, type ThreadMemoryRecord, userPreferences } from "./schema/index";

export interface UserPreferencesSnapshot {
  utilityModel: string | null;
}

export async function getUserPreferences(
  db: DatabaseClient,
  userId: string
): Promise<UserPreferencesSnapshot> {
  const rows = await db
    .select({ utilityModel: userPreferences.utilityModel })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return { utilityModel: rows[0]?.utilityModel ?? null };
}

export async function upsertUserPreferences(
  db: DatabaseClient,
  params: { userId: string; utilityModel: string | null }
): Promise<UserPreferencesSnapshot> {
  const utilityModel = params.utilityModel?.trim() || null;
  const now = new Date();
  await db
    .insert(userPreferences)
    .values({ userId: params.userId, utilityModel, updatedAt: now })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { utilityModel, updatedAt: now },
    });
  return { utilityModel };
}

export async function getThreadMemory(
  db: DatabaseClient,
  threadId: string
): Promise<ThreadMemoryRecord | null> {
  const rows = await db
    .select({ memory: promptThreads.memory })
    .from(promptThreads)
    .where(eq(promptThreads.id, threadId))
    .limit(1);
  return rows[0]?.memory ?? null;
}

export async function saveThreadMemory(
  db: DatabaseClient,
  params: { threadId: string; memory: ThreadMemoryRecord }
): Promise<void> {
  const updated = await db
    .update(promptThreads)
    .set({ memory: params.memory, updatedAt: new Date() })
    .where(eq(promptThreads.id, params.threadId))
    .returning({ id: promptThreads.id });
  if (updated.length === 0) {
    throw new NotFoundError(`Prompt thread ${params.threadId} not found`);
  }
}

/**
 * Replaces an auto-derived placeholder project name with a generated title.
 * Names the user typed or a previous generated title are never overwritten;
 * returns the new name, or null when the project was not eligible.
 */
export async function applyGeneratedProjectName(
  db: DatabaseClient,
  params: { projectId: string; userId: string; name: string }
): Promise<string | null> {
  const name = params.name.trim();
  if (!name) return null;
  const updated = await db
    .update(projects)
    .set({ name, nameSource: "ai", updatedAt: new Date() })
    .where(
      and(
        eq(projects.id, params.projectId),
        eq(projects.userId, params.userId),
        eq(projects.nameSource, "auto")
      )
    )
    .returning({ name: projects.name });
  return updated[0]?.name ?? null;
}

/** Renames a project on explicit user request; it is never auto-renamed afterwards. */
export async function renameProject(
  db: DatabaseClient,
  params: { projectId: string; userId: string; name: string }
): Promise<string> {
  const updated = await db
    .update(projects)
    .set({ name: params.name.trim(), nameSource: "user", updatedAt: new Date() })
    .where(and(eq(projects.id, params.projectId), eq(projects.userId, params.userId)))
    .returning({ name: projects.name });
  const row = updated[0];
  if (!row) {
    throw new NotFoundError(`Project ${params.projectId} not found`);
  }
  return row.name;
}
