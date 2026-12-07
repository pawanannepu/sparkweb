import { describe, expect, it } from "vitest";
import {
  DatabaseConfigError,
  describeDatabaseTarget,
  LOCAL_DEFAULT_DATABASE_URL,
  resolveDatabaseConfig,
} from "./config";

const NEON_POOLED =
  "postgresql://neondb_owner:secret@ep-cool-rain-123456-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

describe("resolveDatabaseConfig", () => {
  it("falls back to the local development database when DATABASE_URL is unset", () => {
    const config = resolveDatabaseConfig({});
    expect(config.usingLocalDefault).toBe(true);
    expect(config.url).toBe(LOCAL_DEFAULT_DATABASE_URL);
    expect(config.provider).toBe("postgres");
    expect(config.options.prepare).toBe(true);
  });

  it("treats an empty DATABASE_URL as unset", () => {
    expect(resolveDatabaseConfig({ DATABASE_URL: "  " }).usingLocalDefault).toBe(true);
  });

  it("adapts a Neon pooled URL copied from the console", () => {
    const config = resolveDatabaseConfig({ DATABASE_URL: NEON_POOLED });
    expect(config.provider).toBe("neon");
    expect(config.pooled).toBe(true);
    // postgres.js would forward channel_binding to the server, which rejects it.
    expect(config.url).not.toContain("channel_binding");
    expect(config.url).toContain("sslmode=require");
    expect(config.options.prepare).toBe(false);
    expect(config.options.idle_timeout).toBeLessThan(300);
    // Migrations go straight to the compute, not through PgBouncer.
    expect(new URL(config.migrationUrl).hostname).toBe(
      "ep-cool-rain-123456.ap-southeast-1.aws.neon.tech"
    );
  });

  it("requires TLS for Neon even when the URL omits sslmode", () => {
    const config = resolveDatabaseConfig({
      DATABASE_URL: "postgres://u:p@ep-x-1.us-east-2.aws.neon.tech/neondb",
    });
    expect(config.url).toContain("sslmode=require");
    expect(config.pooled).toBe(false);
    expect(config.options.prepare).toBe(true);
  });

  it("prefers an explicit DATABASE_URL_UNPOOLED for migrations", () => {
    const config = resolveDatabaseConfig({
      DATABASE_URL: NEON_POOLED,
      DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-direct.ap-southeast-1.aws.neon.tech/neondb",
    });
    expect(new URL(config.migrationUrl).hostname).toBe("ep-direct.ap-southeast-1.aws.neon.tech");
  });

  it("rejects malformed URLs without echoing credentials", () => {
    expect(() => resolveDatabaseConfig({ DATABASE_URL: "mysql://root:hunter2@db/app" })).toThrow(
      DatabaseConfigError
    );
    try {
      resolveDatabaseConfig({ DATABASE_URL: "mysql://root:hunter2@db/app" });
    } catch (err) {
      expect(String(err)).not.toContain("hunter2");
    }
  });

  it("honours DATABASE_POOL_MAX and describes the target without secrets", () => {
    const config = resolveDatabaseConfig({ DATABASE_URL: NEON_POOLED, DATABASE_POOL_MAX: "4" });
    expect(config.options.max).toBe(4);
    const description = describeDatabaseTarget(config);
    expect(description).toContain("neon (pooled)");
    expect(description).not.toContain("secret");
  });
});
