import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPgliteDatabase } from "./client";
import { ForbiddenError, NotFoundError, ValidationError } from "./errors";
import { runPgliteMigrations } from "./migrate";
import { validateSubdomain } from "./publishing-queries";
import { createProject } from "./queries";
import { projects, promptMessages, templateProfiles, users } from "./schema/index";
import {
  type CuratedTemplateInput,
  createBlankProjectWithStarter,
  getProjectHydration,
  getPublishedTemplateBySlug,
  listPublishedTemplates,
  listUserProjects,
  markTemplatePreviewStatus,
  remixTemplateToProject,
  syncCuratedTemplates,
  TEMPLATE_CURATOR_USER,
} from "./template-queries";

describe("template library & remixing db queries", () => {
  let pglite: PGlite;
  let testDb: ReturnType<typeof createPgliteDatabase>;
  const ownerId = "11111111-1111-1111-1111-111111111111";
  const otherUserId = "22222222-2222-2222-2222-222222222222";

  const sampleTemplates: CuratedTemplateInput[] = [
    {
      slug: "saas-landing",
      name: "PulseFlow SaaS Landing",
      description: "Marketing site with pricing toggle",
      category: "landing",
      tags: ["marketing", "pricing"],
      starterPrompt: "Change palette to emerald",
      featuredOrder: 1,
      files: {
        "index.html": { content: "<html><body>Landing</body></html>" },
        "src/App.tsx": { content: "export default function App() { return <div>Landing</div>; }" },
      },
      sourceChecksum: "tpl-0000000000000001",
    },
    {
      slug: "booking-system",
      name: "Atelier Booking System",
      description: "PGlite powered appointment scheduler",
      category: "booking",
      tags: ["scheduling", "pglite"],
      starterPrompt: "Add staff selector",
      featuredOrder: 2,
      files: {
        "index.html": { content: "<html><body>Booking</body></html>" },
        "src/App.tsx": { content: "export default function App() { return <div>Booking</div>; }" },
      },
      sourceChecksum: "tpl-0000000000000002",
    },
  ];

  beforeAll(async () => {
    pglite = new PGlite();
    testDb = createPgliteDatabase(pglite);
    await runPgliteMigrations(testDb);
    await testDb.insert(users).values([
      { id: ownerId, email: "owner@example.com", name: "Owner" },
      { id: otherUserId, email: "other@example.com", name: "Other" },
    ]);
  }, 30000);

  afterAll(async () => {
    await pglite.close();
  });

  it("syncs curated templates idempotently and resets preview status only on checksum change", async () => {
    await syncCuratedTemplates(testDb, sampleTemplates);

    const listed = await listPublishedTemplates(testDb);
    expect(listed.total).toBe(2);
    expect(listed.items.map((i) => i.slug)).toEqual(["saas-landing", "booking-system"]);

    const updatedStatus = await markTemplatePreviewStatus(testDb, {
      slug: "saas-landing",
      expectedChecksum: "tpl-0000000000000001",
      previewStatus: "ready",
      previewArtifactKey: "templates/saas-landing/tpl-0000000000000001",
    });
    expect(updatedStatus?.previewStatus).toBe("ready");

    // Re-sync with identical checksum preserves ready status
    await syncCuratedTemplates(testDb, sampleTemplates, { force: true });
    const afterSameSync = await getPublishedTemplateBySlug(testDb, { slug: "saas-landing" });
    expect(afterSameSync?.previewStatus).toBe("ready");
    expect(afterSameSync?.previewArtifactKey).toBe("templates/saas-landing/tpl-0000000000000001");

    const firstTpl = sampleTemplates[0];
    const secondTpl = sampleTemplates[1];
    if (!firstTpl || !secondTpl) {
      throw new Error("Expected sample templates");
    }

    // Sync with changed checksum resets previewStatus to pending and clears previewArtifactKey
    const changedTemplates = [
      {
        ...firstTpl,
        sourceChecksum: "tpl-0000000000000099",
        files: {
          ...firstTpl.files,
          "src/App.tsx": {
            content: "export default function App() { return <div>Updated</div>; }",
          },
        },
      },
      secondTpl,
    ];
    await syncCuratedTemplates(testDb, changedTemplates, { force: true });
    const afterChangedSync = await getPublishedTemplateBySlug(testDb, { slug: "saas-landing" });
    expect(afterChangedSync?.previewStatus).toBe("pending");
    expect(afterChangedSync?.previewArtifactKey).toBeNull();
    expect(afterChangedSync?.sourceChecksum).toBe("tpl-0000000000000099");
  });

  it("leaves an unchanged catalogue alone when a new server process starts", async () => {
    const [firstTpl, secondTpl] = sampleTemplates;
    if (!firstTpl || !secondTpl) throw new Error("Expected sample templates");
    await syncCuratedTemplates(testDb, sampleTemplates, { force: true });

    // A separate client has no memo, like a cold start against the same database.
    const coldStart = () => {
      const db = createPgliteDatabase(pglite);
      return { db, transaction: vi.spyOn(db, "transaction") };
    };

    const unchanged = coldStart();
    await syncCuratedTemplates(unchanged.db, sampleTemplates);
    expect(unchanged.transaction).not.toHaveBeenCalled();

    const edited = coldStart();
    const editedPrompt = { ...firstTpl, starterPrompt: "Change palette to amber" };
    await syncCuratedTemplates(edited.db, [editedPrompt, secondTpl]);
    expect(edited.transaction).toHaveBeenCalledTimes(1);
    const afterEdit = await getPublishedTemplateBySlug(testDb, { slug: firstTpl.slug });
    expect(afterEdit?.starterPrompt).toBe("Change palette to amber");

    const removed = coldStart();
    await syncCuratedTemplates(removed.db, [editedPrompt]);
    expect(removed.transaction).toHaveBeenCalledTimes(1);
    expect((await listPublishedTemplates(testDb)).items.map((i) => i.slug)).toEqual([
      firstTpl.slug,
    ]);

    await syncCuratedTemplates(testDb, sampleTemplates, { force: true });
  });

  it("filters published templates and never exposes private user projects or unpublished drafts", async () => {
    await createProject(testDb, {
      userId: ownerId,
      name: "Secret Private App",
      description: "Private scheduling tool",
    });

    const draftProj = await createProject(testDb, {
      userId: TEMPLATE_CURATOR_USER.id,
      name: "Unpublished Draft Template",
      slug: "unpublished-draft",
      isTemplate: true,
    });
    await testDb.insert(templateProfiles).values({
      projectId: draftProj.id,
      category: "dashboard",
      tags: ["draft"],
      starterPrompt: "Draft prompt",
      isPublished: false,
      sourceChecksum: "tpl-draft",
    });

    const filtered = await listPublishedTemplates(testDb, { category: "booking", q: "pglite" });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0]?.slug).toBe("booking-system");

    const draftDetail = await getPublishedTemplateBySlug(testDb, { slug: "unpublished-draft" });
    expect(draftDetail).toBeNull();
  });

  it("remixes a template transactionally, seeds chat context, increments remixCount, and enforces ownership", async () => {
    const remixed = await remixTemplateToProject(testDb, {
      slug: "booking-system",
      userId: ownerId,
      fallbackFiles: {},
    });

    expect(remixed.project.name).toBe("Atelier Booking System (Remix)");
    expect(remixed.project.isTemplate).toBe(false);
    expect(remixed.snapshot.trigger).toBe("remix");
    expect(remixed.snapshot.files["src/App.tsx"]?.content).toContain("Booking");

    const msgs = await testDb
      .select()
      .from(promptMessages)
      .where(eq(promptMessages.threadId, remixed.threadId));
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.role).toBe("assistant");
    expect(msgs[0]?.content).toContain("Remixed from Atelier Booking System");
    expect(msgs[0]?.content).toContain("Add staff selector");

    const tplDetail = await getPublishedTemplateBySlug(testDb, { slug: "booking-system" });
    expect(tplDetail?.remixCount).toBe(1);

    const hydrated = await getProjectHydration(testDb, {
      projectId: remixed.project.id,
      userId: ownerId,
    });
    expect(hydrated.forkedFromTemplate?.slug).toBe("booking-system");
    expect(hydrated.forkedFromTemplate?.starterPrompt).toBe("Add staff selector");

    await expect(
      getProjectHydration(testDb, { projectId: remixed.project.id, userId: otherUserId })
    ).rejects.toThrow(ForbiddenError);

    if (tplDetail) {
      await expect(
        getProjectHydration(testDb, { projectId: tplDetail.id, userId: TEMPLATE_CURATOR_USER.id })
      ).rejects.toThrow(ForbiddenError);
      await expect(
        getProjectHydration(testDb, { projectId: tplDetail.id, userId: ownerId })
      ).rejects.toThrow(NotFoundError);
    }

    const userProjects = await listUserProjects(testDb, { userId: ownerId });
    expect(userProjects.items.every((p) => !p.isTemplate)).toBe(true);
    expect(userProjects.items.some((p) => p.id === remixed.project.id)).toBe(true);
  });

  it("unpublishes curated templates that leave the catalogue without breaking their remixes", async () => {
    const [kept, dropped] = sampleTemplates;
    if (!kept || !dropped) throw new Error("Expected sample templates");

    await syncCuratedTemplates(testDb, [kept], { force: true });
    const listed = await listPublishedTemplates(testDb);
    expect(listed.items.map((i) => i.slug)).toEqual([kept.slug]);
    expect(await getPublishedTemplateBySlug(testDb, { slug: dropped.slug })).toBeNull();

    // The template project row survives, so remixes still know where they came from.
    const remix = (await listUserProjects(testDb, { userId: ownerId })).items.find(
      (p) => p.name === "Atelier Booking System (Remix)"
    );
    expect(remix).toBeDefined();
    if (remix) {
      const hydrated = await getProjectHydration(testDb, { projectId: remix.id, userId: ownerId });
      expect(hydrated.forkedFromTemplate?.slug).toBe(dropped.slug);
    }

    // Returning to the catalogue republishes it.
    await syncCuratedTemplates(testDb, sampleTemplates, { force: true });
    expect(await getPublishedTemplateBySlug(testDb, { slug: dropped.slug })).not.toBeNull();
  });

  it("creates blank starter project and reserves tpl- subdomain prefix", async () => {
    const blank = await createBlankProjectWithStarter(testDb, {
      userId: ownerId,
      starterFiles: { "index.html": { content: "<html>Blank</html>" } },
    });
    expect(blank.project.name).toBe("Untitled Project");
    expect(blank.snapshot.trigger).toBe("manual");

    expect(() => validateSubdomain("tpl-saas-landing")).toThrow(ValidationError);

    // Deleting a parent template sets forkedFromProjectId to null instead of deleting user projects
    const tplProj = await testDb
      .select()
      .from(projects)
      .where(eq(projects.slug, "booking-system"))
      .limit(1);
    if (tplProj[0]) {
      await testDb.delete(projects).where(eq(projects.id, tplProj[0].id));
    }
    const afterDelete = await testDb.select().from(projects).where(eq(projects.userId, ownerId));
    expect(afterDelete.some((p) => p.name === "Atelier Booking System (Remix)")).toBe(true);
  });
});
