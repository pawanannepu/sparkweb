import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyGeneratedProjectName,
  getThreadMemory,
  getUserPreferences,
  renameProject,
  saveThreadMemory,
  upsertUserPreferences,
} from "./chat-queries";
import { createPgliteDatabase } from "./client";
import { NotFoundError } from "./errors";
import { runPgliteMigrations } from "./migrate";
import { createProject } from "./queries";
import { promptThreads, users } from "./schema/index";

describe("chat queries integration with PGlite", () => {
  let pglite: PGlite;
  let testDb: ReturnType<typeof createPgliteDatabase>;
  let ownerId: string;
  let otherId: string;

  beforeAll(async () => {
    pglite = new PGlite();
    testDb = createPgliteDatabase(pglite);
    await runPgliteMigrations(testDb);
    const [owner] = await testDb
      .insert(users)
      .values({ email: "chat-owner@example.com" })
      .returning();
    const [other] = await testDb
      .insert(users)
      .values({ email: "chat-other@example.com" })
      .returning();
    if (!owner || !other) throw new Error("Failed to seed users");
    ownerId = owner.id;
    otherId = other.id;
  }, 30_000);

  afterAll(async () => {
    await pglite.close();
  }, 15_000);

  it("defaults to automatic and upserts the background model preference", async () => {
    expect(await getUserPreferences(testDb, ownerId)).toEqual({ utilityModel: null });
    await upsertUserPreferences(testDb, { userId: ownerId, utilityModel: "openrouter/free" });
    expect((await getUserPreferences(testDb, ownerId)).utilityModel).toBe("openrouter/free");
    await upsertUserPreferences(testDb, { userId: ownerId, utilityModel: "  " });
    expect((await getUserPreferences(testDb, ownerId)).utilityModel).toBeNull();
  });

  it("renames only auto-named projects owned by the user, once", async () => {
    const autoProject = await createProject(testDb, {
      userId: ownerId,
      name: "create a simple todo application where ...",
      nameSource: "auto",
    });
    const userProject = await createProject(testDb, { userId: ownerId, name: "My Portfolio" });

    expect(
      await applyGeneratedProjectName(testDb, {
        projectId: autoProject.id,
        userId: otherId,
        name: "Todo Tracker",
      })
    ).toBeNull();
    expect(
      await applyGeneratedProjectName(testDb, {
        projectId: autoProject.id,
        userId: ownerId,
        name: "Todo Tracker",
      })
    ).toBe("Todo Tracker");
    // Already AI-named: not overwritten again.
    expect(
      await applyGeneratedProjectName(testDb, {
        projectId: autoProject.id,
        userId: ownerId,
        name: "Something Else",
      })
    ).toBeNull();
    expect(
      await applyGeneratedProjectName(testDb, {
        projectId: userProject.id,
        userId: ownerId,
        name: "Overwrite",
      })
    ).toBeNull();

    expect(
      await renameProject(testDb, { projectId: autoProject.id, userId: ownerId, name: "Tasks" })
    ).toBe("Tasks");
    await expect(
      renameProject(testDb, { projectId: autoProject.id, userId: otherId, name: "Nope" })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("persists and replaces thread memory", async () => {
    const project = await createProject(testDb, { userId: ownerId, name: "Memory Project" });
    const [thread] = await testDb
      .insert(promptThreads)
      .values({ projectId: project.id })
      .returning();
    if (!thread) throw new Error("Failed to create thread");

    expect(await getThreadMemory(testDb, thread.id)).toBeNull();
    const memory = {
      facts: ["Primary colors are red and blue"],
      summary: "- Built a todo app\n- Recolored it",
      summarizedThroughSeq: 4,
      updatedAt: new Date(0).toISOString(),
      source: "model" as const,
    };
    await saveThreadMemory(testDb, { threadId: thread.id, memory });
    expect(await getThreadMemory(testDb, thread.id)).toEqual(memory);
    await expect(
      saveThreadMemory(testDb, { threadId: "00000000-0000-0000-0000-00000000dead", memory })
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
