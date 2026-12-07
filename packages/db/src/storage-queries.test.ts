// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "./client";
import { runPgliteMigrations } from "./migrate";
import {
  deleteHostRoute,
  deleteStoredObjectsByPrefix,
  getHostRoute,
  getStoredObject,
  putHostRoute,
  putStoredObject,
} from "./storage-queries";

describe("storage queries integration with PGlite", () => {
  let pglite: PGlite;
  let testDb: ReturnType<typeof createPgliteDatabase>;

  beforeAll(async () => {
    pglite = new PGlite();
    testDb = createPgliteDatabase(pglite);
    await runPgliteMigrations(testDb);
  }, 30_000);

  afterAll(async () => {
    await pglite.close();
  });

  it("round-trips binary bodies byte for byte and overwrites on put", async () => {
    const body = new Uint8Array([0, 255, 1, 128, 10, 13, 0]);
    await putStoredObject(testDb, {
      key: "a/bin.dat",
      body,
      contentType: "application/octet-stream",
    });
    const first = await getStoredObject(testDb, "a/bin.dat");
    expect(first?.body).toBeInstanceOf(Uint8Array);
    expect(Array.from(first?.body ?? [])).toEqual(Array.from(body));
    expect(first?.size).toBe(7);

    await putStoredObject(testDb, {
      key: "a/bin.dat",
      body: new Uint8Array([7]),
      contentType: "image/png",
    });
    const second = await getStoredObject(testDb, "a/bin.dat");
    expect(Array.from(second?.body ?? [])).toEqual([7]);
    expect(second?.contentType).toBe("image/png");
  });

  it("deletes a folder prefix without touching siblings or LIKE look-alikes", async () => {
    const one = new Uint8Array([1]);
    for (const key of ["dep_1/index.html", "dep_1/assets/app.js", "dep_10/index.html", "dep%1/x"]) {
      await putStoredObject(testDb, { key, body: one, contentType: "text/plain" });
    }
    expect(await deleteStoredObjectsByPrefix(testDb, "dep_1")).toBe(2);
    expect(await getStoredObject(testDb, "dep_1/index.html")).toBeNull();
    expect(await getStoredObject(testDb, "dep_10/index.html")).not.toBeNull();
    expect(await getStoredObject(testDb, "dep%1/x")).not.toBeNull();
  });

  it("upserts and deletes host routes", async () => {
    const route = {
      deploymentId: "d1",
      projectId: "p1",
      artifactKey: "deployments/d1",
      updatedAt: new Date(0).toISOString(),
    };
    await putHostRoute(testDb, { hostname: "demo.sparkapps.dev", route });
    await putHostRoute(testDb, {
      hostname: "demo.sparkapps.dev",
      route: { ...route, deploymentId: "d2" },
    });
    expect((await getHostRoute(testDb, "demo.sparkapps.dev"))?.deploymentId).toBe("d2");
    await deleteHostRoute(testDb, "demo.sparkapps.dev");
    expect(await getHostRoute(testDb, "demo.sparkapps.dev")).toBeNull();
  });
});
