import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./client";

describe("db client singleton", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("exports a configured drizzle database instance", () => {
    // Arrange & Act & Assert
    expect(db).toBeDefined();
    expect(typeof db.query).toBe("object");
  });

  it("preserves the postgres connection on globalThis in non production environments", () => {
    // Arrange
    const globalObj = globalThis as unknown as { conn?: unknown };

    // Act & Assert
    expect(globalObj.conn).toBeDefined();
  });

  it("shares one pool when production bundles each load their own copy of the module", async () => {
    const globalObj = globalThis as unknown as { conn?: unknown };
    const original = globalObj.conn;
    globalObj.conn = undefined;
    vi.stubEnv("NODE_ENV", "production");

    try {
      vi.resetModules();
      await import("./client");
      const poolOfFirstCopy = globalObj.conn;
      vi.resetModules();
      await import("./client");

      expect(poolOfFirstCopy).toBeDefined();
      expect(globalObj.conn).toBe(poolOfFirstCopy);
    } finally {
      globalObj.conn = original;
    }
  });

  it("creates an in memory pglite database instance with query schema", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { createPgliteDatabase } = await import("./client");
    const pglite = new PGlite();
    const testDb = createPgliteDatabase(pglite);

    expect(testDb).toBeDefined();
    expect(typeof testDb.select).toBe("function");
    await pglite.close();
  }, 30000);
});
