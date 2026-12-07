// @vitest-environment node
import { describe, expect, it } from "vitest";
import { collectStartupWarnings, runServerStartup } from "./server-startup";

describe("server startup", () => {
  it("warns about missing secrets", () => {
    expect(collectStartupWarnings({ NODE_ENV: "production" })).toHaveLength(2);
    expect(
      collectStartupWarnings({
        NODE_ENV: "production",
        SPARK_ENCRYPTION_KEY: "k",
        AUTH_SECRET: "s",
      })
    ).toEqual([]);
  });

  it("refuses to start in production without DATABASE_URL", async () => {
    await expect(runServerStartup({ NODE_ENV: "production" })).rejects.toThrow(/DATABASE_URL/);
  });

  it("skips migrations when auto-migrate is off", async () => {
    const report = await runServerStartup({
      NODE_ENV: "development",
      DB_AUTO_MIGRATE: "false",
      SPARK_ENCRYPTION_KEY: "k",
      DATABASE_URL: "postgres://u:p@ep-x-pooler.us-east-2.aws.neon.tech/neondb",
    });
    expect(report.migrated).toBe(false);
    expect(report.database).toBe("neon (pooled) at ep-x-pooler.us-east-2.aws.neon.tech/neondb");
  });
});
