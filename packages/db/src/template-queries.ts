import { and, asc, desc, eq, ilike, inArray, notInArray, or, sql } from "drizzle-orm";
import { computeSnapshotTreeHash } from "./crypto";
import { ForbiddenError, NotFoundError } from "./errors";
import { createProject, type DatabaseClient } from "./queries";
import {
  type Project,
  type ProjectNameSource,
  projectBranches,
  projects,
  promptMessages,
  promptThreads,
  type Snapshot,
  type SnapshotFilesMap,
  snapshots,
  type TemplateCategoryRecord,
  type TemplatePreviewStatusRecord,
  type TemplateProfile,
  templateProfiles,
  users,
} from "./schema/index";

export const TEMPLATE_CURATOR_USER = {
  id: "00000000-0000-0000-0000-000000000002",
  email: "templates@sparkweb.local",
  name: "Sparkweb Templates",
} as const;

export interface CuratedTemplateInput {
  slug: string;
  name: string;
  description: string;
  category: TemplateCategoryRecord;
  tags: string[];
  starterPrompt: string;
  featuredOrder: number;
  files: SnapshotFilesMap;
  sourceChecksum: string;
}

export interface PublishedTemplateSummaryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: TemplateCategoryRecord;
  tags: string[];
  remixCount: number;
  featuredOrder: number;
  previewStatus: TemplatePreviewStatusRecord;
  previewArtifactKey: string | null;
  sourceChecksum: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublishedTemplateDetailRow extends PublishedTemplateSummaryRow {
  starterPrompt: string;
  fileCount: number;
  files?: SnapshotFilesMap;
}

interface SyncMemoEntry {
  syncedHash: string | null;
  inFlight: Promise<void> | null;
}

const globalForTemplateSync = globalThis as unknown as {
  sparkTemplateSyncMemo?: WeakMap<object, SyncMemoEntry>;
};

function getSyncMemoMap(): WeakMap<object, SyncMemoEntry> {
  if (!globalForTemplateSync.sparkTemplateSyncMemo) {
    globalForTemplateSync.sparkTemplateSyncMemo = new WeakMap<object, SyncMemoEntry>();
  }
  return globalForTemplateSync.sparkTemplateSyncMemo;
}

/**
 * Covers every field the sync writes (`sourceChecksum` stands in for the files), so the stored
 * catalogue and the one in code have equal checksums exactly when there is nothing to write.
 */
function computeCatalogChecksum(templates: readonly Omit<CuratedTemplateInput, "files">[]): string {
  return templates
    .map((t) =>
      JSON.stringify([
        t.slug,
        t.sourceChecksum,
        t.name.trim(),
        t.description.trim(),
        t.category,
        t.featuredOrder,
        t.tags,
        t.starterPrompt,
      ])
    )
    .sort()
    .join("|");
}

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function formatSeededRemixMessage(
  templateName: string,
  description: string | null | undefined,
  starterPrompt: string
): string {
  const desc = description?.trim() ? ` ${description.trim()}` : "";
  return `Remixed from ${templateName}.${desc}\n\nTry asking: "${starterPrompt}"`;
}

export async function ensureTemplateCuratorUser(db: DatabaseClient): Promise<void> {
  await db
    .insert(users)
    .values({
      id: TEMPLATE_CURATOR_USER.id,
      email: TEMPLATE_CURATOR_USER.email,
      name: TEMPLATE_CURATOR_USER.name,
    })
    .onConflictDoNothing({ target: users.id });
}

async function performCuratedTemplateSync(
  db: DatabaseClient,
  templates: readonly CuratedTemplateInput[]
): Promise<void> {
  await db.transaction(async (tx) => {
    await ensureTemplateCuratorUser(tx);

    for (const tpl of templates) {
      const existingProjects = await tx
        .select()
        .from(projects)
        .where(and(eq(projects.userId, TEMPLATE_CURATOR_USER.id), eq(projects.slug, tpl.slug)))
        .limit(1);

      const existingProject = existingProjects[0];
      const fileCount = Object.keys(tpl.files).length;
      const treeHash = computeSnapshotTreeHash(tpl.files);

      if (!existingProject) {
        const insertedProj = await tx
          .insert(projects)
          .values({
            userId: TEMPLATE_CURATOR_USER.id,
            name: tpl.name.trim(),
            description: tpl.description.trim(),
            slug: tpl.slug,
            isTemplate: true,
          })
          .returning();

        const createdProj = insertedProj[0];
        if (!createdProj) {
          throw new Error(`Failed to insert template project ${tpl.slug}`);
        }

        const insertedBranch = await tx
          .insert(projectBranches)
          .values({
            projectId: createdProj.id,
            name: "main",
            headSnapshotId: null,
          })
          .returning();

        const mainBranch = insertedBranch[0];
        if (!mainBranch) {
          throw new Error(`Failed to create main branch for template ${tpl.slug}`);
        }

        const insertedSnapshot = await tx
          .insert(snapshots)
          .values({
            projectId: createdProj.id,
            branchId: mainBranch.id,
            branchName: "main",
            treeHash,
            files: tpl.files,
            fileCount,
            message: `Curated starter template: ${tpl.name}`,
            trigger: "manual",
          })
          .returning();

        const seedSnapshot = insertedSnapshot[0];
        if (!seedSnapshot) {
          throw new Error(`Failed to create initial snapshot for template ${tpl.slug}`);
        }

        await tx
          .update(projectBranches)
          .set({ headSnapshotId: seedSnapshot.id, updatedAt: new Date() })
          .where(eq(projectBranches.id, mainBranch.id));

        await tx
          .update(projects)
          .set({
            activeBranchId: mainBranch.id,
            currentSnapshotId: seedSnapshot.id,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, createdProj.id));

        await tx
          .insert(templateProfiles)
          .values({
            projectId: createdProj.id,
            category: tpl.category,
            tags: tpl.tags,
            starterPrompt: tpl.starterPrompt,
            previewArtifactKey: null,
            previewStatus: "pending",
            remixCount: 0,
            featuredOrder: tpl.featuredOrder,
            isPublished: true,
            sourceChecksum: tpl.sourceChecksum,
          })
          .onConflictDoUpdate({
            target: templateProfiles.projectId,
            set: {
              category: tpl.category,
              tags: tpl.tags,
              starterPrompt: tpl.starterPrompt,
              featuredOrder: tpl.featuredOrder,
              isPublished: true,
              sourceChecksum: tpl.sourceChecksum,
              previewStatus: "pending",
              previewArtifactKey: null,
              updatedAt: new Date(),
            },
          });
      } else {
        const existingProfiles = await tx
          .select()
          .from(templateProfiles)
          .where(eq(templateProfiles.projectId, existingProject.id))
          .limit(1);

        const existingProfile = existingProfiles[0];
        const checksumChanged =
          !existingProfile || existingProfile.sourceChecksum !== tpl.sourceChecksum;

        if (checksumChanged) {
          let branchId = existingProject.activeBranchId;
          if (!branchId) {
            const branches = await tx
              .select({ id: projectBranches.id })
              .from(projectBranches)
              .where(
                and(
                  eq(projectBranches.projectId, existingProject.id),
                  eq(projectBranches.name, "main")
                )
              )
              .limit(1);
            branchId = branches[0]?.id ?? null;

            if (!branchId) {
              const createdBranch = await tx
                .insert(projectBranches)
                .values({
                  projectId: existingProject.id,
                  name: "main",
                  headSnapshotId: null,
                })
                .returning();
              branchId = createdBranch[0]?.id ?? null;
            }
          }

          const insertedSnapshot = await tx
            .insert(snapshots)
            .values({
              projectId: existingProject.id,
              parentId: existingProject.currentSnapshotId,
              branchId,
              branchName: "main",
              treeHash,
              files: tpl.files,
              fileCount,
              message: `Curated template update: ${tpl.name}`,
              trigger: "manual",
            })
            .returning();

          const nextSnapshot = insertedSnapshot[0];
          if (nextSnapshot) {
            if (branchId) {
              await tx
                .update(projectBranches)
                .set({ headSnapshotId: nextSnapshot.id, updatedAt: new Date() })
                .where(eq(projectBranches.id, branchId));
            }
            await tx
              .update(projects)
              .set({
                name: tpl.name.trim(),
                description: tpl.description.trim(),
                isTemplate: true,
                activeBranchId: branchId,
                currentSnapshotId: nextSnapshot.id,
                updatedAt: new Date(),
              })
              .where(eq(projects.id, existingProject.id));
          }
        } else {
          await tx
            .update(projects)
            .set({
              name: tpl.name.trim(),
              description: tpl.description.trim(),
              isTemplate: true,
              updatedAt: new Date(),
            })
            .where(eq(projects.id, existingProject.id));
        }

        await tx
          .insert(templateProfiles)
          .values({
            projectId: existingProject.id,
            category: tpl.category,
            tags: tpl.tags,
            starterPrompt: tpl.starterPrompt,
            previewArtifactKey: null,
            previewStatus: "pending",
            remixCount: 0,
            featuredOrder: tpl.featuredOrder,
            isPublished: true,
            sourceChecksum: tpl.sourceChecksum,
          })
          .onConflictDoUpdate({
            target: templateProfiles.projectId,
            set: checksumChanged
              ? {
                  category: tpl.category,
                  tags: tpl.tags,
                  starterPrompt: tpl.starterPrompt,
                  featuredOrder: tpl.featuredOrder,
                  isPublished: true,
                  sourceChecksum: tpl.sourceChecksum,
                  previewStatus: "pending",
                  previewArtifactKey: null,
                  updatedAt: new Date(),
                }
              : {
                  category: tpl.category,
                  tags: tpl.tags,
                  starterPrompt: tpl.starterPrompt,
                  featuredOrder: tpl.featuredOrder,
                  isPublished: true,
                  updatedAt: new Date(),
                },
          });
      }
    }

    // Retire curated templates that left the catalogue. Unpublish rather than delete:
    // remixed projects keep a forkedFromProjectId pointing at the template project.
    const retired = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.userId, TEMPLATE_CURATOR_USER.id),
          eq(projects.isTemplate, true),
          notInArray(
            projects.slug,
            templates.map((tpl) => tpl.slug)
          )
        )
      );
    if (retired.length > 0) {
      await tx
        .update(templateProfiles)
        .set({ isPublished: false, updatedAt: new Date() })
        .where(
          inArray(
            templateProfiles.projectId,
            retired.map((row) => row.id)
          )
        );
    }
  });
}

/**
 * The memo below starts empty in every new server process, and on serverless hosts that is
 * every cold start. This single read spares those the whole sync transaction (a dozen
 * statements, each a round trip or two) when it would only rewrite what is already stored.
 */
async function isCatalogStored(db: DatabaseClient, targetHash: string): Promise<boolean> {
  const published = await db
    .select({
      slug: projects.slug,
      name: projects.name,
      description: projects.description,
      category: templateProfiles.category,
      tags: templateProfiles.tags,
      starterPrompt: templateProfiles.starterPrompt,
      featuredOrder: templateProfiles.featuredOrder,
      sourceChecksum: templateProfiles.sourceChecksum,
    })
    .from(projects)
    .innerJoin(templateProfiles, eq(templateProfiles.projectId, projects.id))
    .where(
      and(
        eq(projects.userId, TEMPLATE_CURATOR_USER.id),
        eq(projects.isTemplate, true),
        eq(templateProfiles.isPublished, true)
      )
    );

  const stored = published.map((row) => ({ ...row, description: row.description ?? "" }));
  return computeCatalogChecksum(stored) === targetHash;
}

export async function syncCuratedTemplates(
  db: DatabaseClient,
  templates: readonly CuratedTemplateInput[],
  options?: { force?: boolean }
): Promise<void> {
  if (templates.length === 0) return;

  const targetHash = computeCatalogChecksum(templates);
  const memoMap = getSyncMemoMap();
  let entry = memoMap.get(db);
  if (!entry) {
    entry = { syncedHash: null, inFlight: null };
    memoMap.set(db, entry);
  }

  if (!options?.force && entry.syncedHash === targetHash) {
    return;
  }

  if (entry.inFlight) {
    await entry.inFlight;
    if (!options?.force && entry.syncedHash === targetHash) {
      return;
    }
  }

  const syncIfNeeded = async () => {
    if (options?.force || !(await isCatalogStored(db, targetHash))) {
      await performCuratedTemplateSync(db, templates);
    }
    entry.syncedHash = targetHash;
  };

  const runPromise = syncIfNeeded().finally(() => {
    if (entry.inFlight === runPromise) {
      entry.inFlight = null;
    }
  });

  entry.inFlight = runPromise;
  await runPromise;
}

export async function listPublishedTemplates(
  db: DatabaseClient,
  params?: {
    category?: TemplateCategoryRecord;
    q?: string;
    limit?: number;
    offset?: number;
  }
): Promise<{
  items: PublishedTemplateSummaryRow[];
  total: number;
  limit: number;
  offset: number;
}> {
  const limit = Math.min(Math.max(params?.limit ?? 24, 1), 50);
  const offset = Math.max(params?.offset ?? 0, 0);

  const conditions = [eq(projects.isTemplate, true), eq(templateProfiles.isPublished, true)];

  if (params?.category) {
    conditions.push(eq(templateProfiles.category, params.category));
  }

  const trimmedQuery = params?.q?.trim();
  if (trimmedQuery) {
    const pattern = `%${escapeIlikePattern(trimmedQuery)}%`;
    const searchCond = or(
      ilike(projects.name, pattern),
      ilike(projects.description, pattern),
      sql`${templateProfiles.tags}::text ILIKE ${pattern}`
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const whereClause = and(...conditions);

  const countRows = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(templateProfiles)
    .innerJoin(projects, eq(templateProfiles.projectId, projects.id))
    .where(whereClause);

  const total = Number(countRows[0]?.total ?? 0);

  const rows = await db
    .select({
      id: projects.id,
      slug: projects.slug,
      name: projects.name,
      description: projects.description,
      category: templateProfiles.category,
      tags: templateProfiles.tags,
      remixCount: templateProfiles.remixCount,
      featuredOrder: templateProfiles.featuredOrder,
      previewStatus: templateProfiles.previewStatus,
      previewArtifactKey: templateProfiles.previewArtifactKey,
      sourceChecksum: templateProfiles.sourceChecksum,
      createdAt: projects.createdAt,
      updatedAt: templateProfiles.updatedAt,
    })
    .from(templateProfiles)
    .innerJoin(projects, eq(templateProfiles.projectId, projects.id))
    .where(whereClause)
    .orderBy(asc(templateProfiles.featuredOrder), asc(projects.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    items: rows.map((row) => ({
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    })),
    total,
    limit,
    offset,
  };
}

export async function getPublishedTemplateBySlug(
  db: DatabaseClient,
  params: { slug: string; includeFiles?: boolean }
): Promise<PublishedTemplateDetailRow | null> {
  const rows = await db
    .select({
      id: projects.id,
      slug: projects.slug,
      name: projects.name,
      description: projects.description,
      currentSnapshotId: projects.currentSnapshotId,
      category: templateProfiles.category,
      tags: templateProfiles.tags,
      starterPrompt: templateProfiles.starterPrompt,
      remixCount: templateProfiles.remixCount,
      featuredOrder: templateProfiles.featuredOrder,
      previewStatus: templateProfiles.previewStatus,
      previewArtifactKey: templateProfiles.previewArtifactKey,
      sourceChecksum: templateProfiles.sourceChecksum,
      createdAt: projects.createdAt,
      updatedAt: templateProfiles.updatedAt,
    })
    .from(templateProfiles)
    .innerJoin(projects, eq(templateProfiles.projectId, projects.id))
    .where(
      and(
        eq(projects.slug, params.slug),
        eq(projects.isTemplate, true),
        eq(templateProfiles.isPublished, true)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  let fileCount = 0;
  let files: SnapshotFilesMap | undefined;

  if (row.currentSnapshotId) {
    if (params.includeFiles) {
      const snapRows = await db
        .select({ fileCount: snapshots.fileCount, files: snapshots.files })
        .from(snapshots)
        .where(eq(snapshots.id, row.currentSnapshotId))
        .limit(1);
      if (snapRows[0]) {
        fileCount = snapRows[0].fileCount;
        files = snapRows[0].files;
      }
    } else {
      const snapRows = await db
        .select({ fileCount: snapshots.fileCount })
        .from(snapshots)
        .where(eq(snapshots.id, row.currentSnapshotId))
        .limit(1);
      if (snapRows[0]) {
        fileCount = snapRows[0].fileCount;
      }
    }
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    tags: Array.isArray(row.tags) ? row.tags : [],
    starterPrompt: row.starterPrompt,
    remixCount: row.remixCount,
    featuredOrder: row.featuredOrder,
    previewStatus: row.previewStatus,
    previewArtifactKey: row.previewArtifactKey,
    sourceChecksum: row.sourceChecksum,
    fileCount,
    files,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function markTemplatePreviewStatus(
  db: DatabaseClient,
  params: {
    slug: string;
    expectedChecksum: string;
    previewStatus: "ready" | "failed";
    previewArtifactKey?: string | null;
  }
): Promise<TemplateProfile | null> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(templateProfiles, eq(templateProfiles.projectId, projects.id))
    .where(
      and(
        eq(projects.slug, params.slug),
        eq(projects.isTemplate, true),
        eq(templateProfiles.isPublished, true)
      )
    )
    .limit(1);

  const proj = rows[0];
  if (!proj) {
    return null;
  }

  const updated = await db
    .update(templateProfiles)
    .set({
      previewStatus: params.previewStatus,
      previewArtifactKey:
        params.previewStatus === "ready" ? (params.previewArtifactKey ?? null) : null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(templateProfiles.projectId, proj.id),
        eq(templateProfiles.sourceChecksum, params.expectedChecksum)
      )
    )
    .returning();

  return updated[0] ?? null;
}

export async function remixTemplateToProject(
  db: DatabaseClient,
  params: {
    slug: string;
    userId: string;
    fallbackFiles: SnapshotFilesMap;
  }
): Promise<{ project: Project; snapshot: Snapshot; threadId: string }> {
  if (params.userId === TEMPLATE_CURATOR_USER.id) {
    throw new ForbiddenError("System curator account cannot create remixes");
  }

  return db.transaction(async (tx) => {
    const templateRows = await tx
      .select({
        projectId: projects.id,
        name: projects.name,
        description: projects.description,
        currentSnapshotId: projects.currentSnapshotId,
        starterPrompt: templateProfiles.starterPrompt,
      })
      .from(templateProfiles)
      .innerJoin(projects, eq(templateProfiles.projectId, projects.id))
      .where(
        and(
          eq(projects.slug, params.slug),
          eq(projects.isTemplate, true),
          eq(templateProfiles.isPublished, true)
        )
      )
      .limit(1);

    const tpl = templateRows[0];
    if (!tpl) {
      throw new NotFoundError(`Template '${params.slug}' not found`);
    }

    let sourceFiles: SnapshotFilesMap = params.fallbackFiles;
    if (tpl.currentSnapshotId) {
      const snapRows = await tx
        .select({ files: snapshots.files })
        .from(snapshots)
        .where(eq(snapshots.id, tpl.currentSnapshotId))
        .limit(1);
      if (snapRows[0]?.files && Object.keys(snapRows[0].files).length > 0) {
        sourceFiles = snapRows[0].files;
      }
    }

    const createdProject = await createProject(tx, {
      userId: params.userId,
      name: `${tpl.name} (Remix)`,
      description: tpl.description ?? undefined,
      isTemplate: false,
      forkedFromProjectId: tpl.projectId,
    });

    const treeHash = computeSnapshotTreeHash(sourceFiles);
    const fileCount = Object.keys(sourceFiles).length;

    const insertedSnapshots = await tx
      .insert(snapshots)
      .values({
        projectId: createdProject.id,
        branchId: createdProject.activeBranchId,
        branchName: "main",
        treeHash,
        files: sourceFiles,
        fileCount,
        message: `Remixed from ${tpl.name}`,
        trigger: "remix",
      })
      .returning();

    const snapshot = insertedSnapshots[0];
    if (!snapshot) {
      throw new Error("Failed to create initial remix snapshot");
    }

    if (createdProject.activeBranchId) {
      await tx
        .update(projectBranches)
        .set({ headSnapshotId: snapshot.id, updatedAt: new Date() })
        .where(eq(projectBranches.id, createdProject.activeBranchId));
    }

    const updatedProjects = await tx
      .update(projects)
      .set({ currentSnapshotId: snapshot.id, updatedAt: new Date() })
      .where(eq(projects.id, createdProject.id))
      .returning();

    const finalProject = updatedProjects[0] ?? {
      ...createdProject,
      currentSnapshotId: snapshot.id,
    };

    const insertedThreads = await tx
      .insert(promptThreads)
      .values({
        projectId: finalProject.id,
        title: "Main thread",
      })
      .returning();

    const thread = insertedThreads[0];
    if (!thread) {
      throw new Error("Failed to create prompt thread for remixed project");
    }

    await tx.insert(promptMessages).values({
      threadId: thread.id,
      seq: 1,
      role: "assistant",
      content: formatSeededRemixMessage(tpl.name, tpl.description, tpl.starterPrompt),
      snapshotId: snapshot.id,
      status: "completed",
    });

    await tx
      .update(templateProfiles)
      .set({
        remixCount: sql`${templateProfiles.remixCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(templateProfiles.projectId, tpl.projectId));

    return {
      project: finalProject,
      snapshot,
      threadId: thread.id,
    };
  });
}

export async function listUserProjects(
  db: DatabaseClient,
  params: { userId: string; limit?: number; offset?: number }
): Promise<{
  items: Project[];
  total: number;
  limit: number;
  offset: number;
}> {
  if (params.userId === TEMPLATE_CURATOR_USER.id) {
    throw new ForbiddenError("System curator account cannot list user workspaces");
  }

  const limit = Math.min(Math.max(params.limit ?? 24, 1), 50);
  const offset = Math.max(params.offset ?? 0, 0);
  const whereClause = and(eq(projects.userId, params.userId), eq(projects.isTemplate, false));

  const countRows = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(projects)
    .where(whereClause);

  const total = Number(countRows[0]?.total ?? 0);

  const rows = await db
    .select()
    .from(projects)
    .where(whereClause)
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    items: rows,
    total,
    limit,
    offset,
  };
}

export async function createBlankProjectWithStarter(
  db: DatabaseClient,
  params: {
    userId: string;
    name?: string;
    description?: string;
    starterFiles: SnapshotFilesMap;
    /** Defaults to `auto` when no name is given, otherwise `user`. */
    nameSource?: ProjectNameSource;
  }
): Promise<{ project: Project; snapshot: Snapshot; threadId: string }> {
  if (params.userId === TEMPLATE_CURATOR_USER.id) {
    throw new ForbiddenError("System curator account cannot create blank workspaces");
  }

  return db.transaction(async (tx) => {
    const explicitName = params.name?.trim();
    const projectName = explicitName || "Untitled Project";
    const createdProject = await createProject(tx, {
      userId: params.userId,
      name: projectName,
      description: params.description?.trim(),
      isTemplate: false,
      nameSource: params.nameSource ?? (explicitName ? "user" : "auto"),
    });

    const treeHash = computeSnapshotTreeHash(params.starterFiles);
    const fileCount = Object.keys(params.starterFiles).length;

    const insertedSnapshots = await tx
      .insert(snapshots)
      .values({
        projectId: createdProject.id,
        branchId: createdProject.activeBranchId,
        branchName: "main",
        treeHash,
        files: params.starterFiles,
        fileCount,
        message: "Initial starter project",
        trigger: "manual",
      })
      .returning();

    const snapshot = insertedSnapshots[0];
    if (!snapshot) {
      throw new Error("Failed to create initial blank starter snapshot");
    }

    if (createdProject.activeBranchId) {
      await tx
        .update(projectBranches)
        .set({ headSnapshotId: snapshot.id, updatedAt: new Date() })
        .where(eq(projectBranches.id, createdProject.activeBranchId));
    }

    const updatedProjects = await tx
      .update(projects)
      .set({ currentSnapshotId: snapshot.id, updatedAt: new Date() })
      .where(eq(projects.id, createdProject.id))
      .returning();

    const finalProject = updatedProjects[0] ?? {
      ...createdProject,
      currentSnapshotId: snapshot.id,
    };

    const insertedThreads = await tx
      .insert(promptThreads)
      .values({
        projectId: finalProject.id,
        title: "Main thread",
      })
      .returning();

    const thread = insertedThreads[0];
    if (!thread) {
      throw new Error("Failed to create prompt thread for blank project");
    }

    return {
      project: finalProject,
      snapshot,
      threadId: thread.id,
    };
  });
}

export interface ProjectHydrationResult {
  project: Project;
  currentSnapshot: Snapshot | null;
  defaultThreadId: string | null;
  forkedFromTemplate: {
    id: string;
    name: string;
    slug: string;
    starterPrompt: string | null;
  } | null;
}

export async function getProjectHydration(
  db: DatabaseClient,
  params: { projectId: string; userId: string }
): Promise<ProjectHydrationResult> {
  if (params.userId === TEMPLATE_CURATOR_USER.id) {
    throw new ForbiddenError("System curator account cannot access user projects");
  }

  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .limit(1);

  const project = projectRows[0];
  if (!project || project.isTemplate) {
    throw new NotFoundError(`Project ${params.projectId} not found`);
  }

  if (project.userId !== params.userId) {
    throw new ForbiddenError("You do not have access to this project");
  }

  let currentSnapshot: Snapshot | null = null;
  if (project.currentSnapshotId) {
    const snapRows = await db
      .select()
      .from(snapshots)
      .where(eq(snapshots.id, project.currentSnapshotId))
      .limit(1);
    currentSnapshot = snapRows[0] ?? null;
  }

  const threadRows = await db
    .select({ id: promptThreads.id })
    .from(promptThreads)
    .where(eq(promptThreads.projectId, project.id))
    .orderBy(asc(promptThreads.createdAt))
    .limit(1);
  const defaultThreadId = threadRows[0]?.id ?? null;

  let forkedFromTemplate: ProjectHydrationResult["forkedFromTemplate"] = null;
  if (project.forkedFromProjectId) {
    const parentRows = await db
      .select({
        id: projects.id,
        name: projects.name,
        slug: projects.slug,
        starterPrompt: templateProfiles.starterPrompt,
      })
      .from(projects)
      .leftJoin(templateProfiles, eq(templateProfiles.projectId, projects.id))
      .where(eq(projects.id, project.forkedFromProjectId))
      .limit(1);

    if (parentRows[0]) {
      forkedFromTemplate = {
        id: parentRows[0].id,
        name: parentRows[0].name,
        slug: parentRows[0].slug,
        starterPrompt: parentRows[0].starterPrompt ?? null,
      };
    }
  }

  return {
    project,
    currentSnapshot,
    defaultThreadId,
    forkedFromTemplate,
  };
}
