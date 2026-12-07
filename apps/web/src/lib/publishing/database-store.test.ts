// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createPgliteDatabase, runPgliteMigrations } from "@spark/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LocalFsArtifactStore } from "./artifact-store";
import { DatabaseArtifactStore, DatabaseHostingAdapter } from "./database-store";

describe("database-backed publishing storage", () => {
  let pglite: PGlite;
  let testDb: ReturnType<typeof createPgliteDatabase>;
  let tempDir: string;

  beforeAll(async () => {
    pglite = new PGlite();
    testDb = createPgliteDatabase(pglite);
    await runPgliteMigrations(testDb);
    tempDir = await mkdtemp(path.join(os.tmpdir(), "spark-dbstore-"));
  }, 30_000);

  afterAll(async () => {
    await pglite.close();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("uploads a built site and serves each file with its content type", async () => {
    const dist = path.join(tempDir, "dist");
    await mkdir(path.join(dist, "assets"), { recursive: true });
    await writeFile(path.join(dist, "index.html"), "<h1>hi</h1>");
    await writeFile(path.join(dist, "assets", "app.js"), "console.log(1)");

    const store = new DatabaseArtifactStore(testDb);
    const summary = await store.uploadDirectory("deployments/d1", dist);
    expect(summary.fileCount).toBe(2);

    const html = await store.getObject("deployments/d1/index.html");
    expect(new TextDecoder().decode(html?.body)).toBe("<h1>hi</h1>");
    expect(html?.contentType).toContain("text/html");

    await store.deletePrefix("deployments/d1");
    expect(await store.getObject("deployments/d1/index.html")).toBeNull();
  });

  it("does not serve a stale cached copy after an overwrite", async () => {
    const store = new DatabaseArtifactStore(testDb);
    await store.putObject("attachments/x.png", new Uint8Array([1]), "image/png");
    await store.getObject("attachments/x.png");
    await store.putObject("attachments/x.png", new Uint8Array([2]), "image/png");
    expect(Array.from((await store.getObject("attachments/x.png"))?.body ?? [])).toEqual([2]);
  });

  it("falls back to files written by the legacy disk store", async () => {
    const legacyDir = path.join(tempDir, "legacy");
    const legacy = new LocalFsArtifactStore(legacyDir);
    await legacy.putObject("old/file.txt", new TextEncoder().encode("legacy"), "text/plain");
    const store = new DatabaseArtifactStore(testDb, { legacy });
    const found = await store.getObject("old/file.txt");
    expect(new TextDecoder().decode(found?.body)).toBe("legacy");
    expect(await new DatabaseArtifactStore(testDb).getObject("old/file.txt")).toBeNull();
  });

  it("stores live routes case-insensitively and without ports", async () => {
    const adapter = new DatabaseHostingAdapter(testDb);
    await adapter.putRoute("Demo.SparkApps.dev:3000", {
      deploymentId: "d1",
      projectId: "p1",
      artifactKey: "deployments/d1",
      updatedAt: new Date(0).toISOString(),
    });
    expect((await adapter.getRoute("demo.sparkapps.dev"))?.deploymentId).toBe("d1");
    await adapter.deleteRoute("demo.sparkapps.dev");
    expect(await adapter.getRoute("demo.sparkapps.dev")).toBeNull();
  });
});
