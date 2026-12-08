import { describeDatabaseTarget, resolveDatabaseConfig } from "@spark/db";
import { findMigrationsFolder, migrateDatabase } from "@spark/db/auto-migrate";
import { z } from "zod";

const StartupEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  NEXT_PHASE: z.string().optional(),
  /** Set to "false" to manage migrations yourself with `pnpm db:migrate`. */
  DB_AUTO_MIGRATE: z.enum(["true", "false"]).optional(),
  SPARK_ENCRYPTION_KEY: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
});

export interface StartupReport {
  database: string;
  migrated: boolean;
  warnings: string[];
}

/** Pure: which required production settings are missing. */
export function collectStartupWarnings(env: z.infer<typeof StartupEnvSchema>): string[] {
  const warnings: string[] = [];
  if (!env.SPARK_ENCRYPTION_KEY) {
    warnings.push("SPARK_ENCRYPTION_KEY is not set: saving provider API keys will fail.");
  }
  if (!env.AUTH_SECRET && !env.SPARK_ENCRYPTION_KEY && env.NODE_ENV === "production") {
    warnings.push(
      "Neither AUTH_SECRET nor SPARK_ENCRYPTION_KEY is set: OAuth sign-in will fail and instant preview is disabled."
    );
  }
  return warnings;
}

/**
 * Validates configuration and brings the database schema up to date. A bad DATABASE_URL
 * fails fast with a readable message; a temporarily unreachable database only logs, so
 * the server still starts and recovers once the database is back.
 */
export async function runServerStartup(
  rawEnv: Record<string, string | undefined> = process.env
): Promise<StartupReport> {
  const env = StartupEnvSchema.parse(rawEnv);
  const config = resolveDatabaseConfig(rawEnv);
  const report: StartupReport = {
    database: describeDatabaseTarget(config),
    migrated: false,
    warnings: collectStartupWarnings(env),
  };

  if (config.usingLocalDefault && env.NODE_ENV === "production") {
    throw new Error(
      "DATABASE_URL is not set. Add your Postgres (e.g. Neon) connection string to the environment."
    );
  }

  for (const warning of report.warnings) console.warn(`[startup] ${warning}`);

  const skipMigrations =
    env.DB_AUTO_MIGRATE === "false" ||
    env.NODE_ENV === "test" ||
    env.NEXT_PHASE === "phase-production-build";
  if (skipMigrations) return report;

  const folder = findMigrationsFolder();
  if (!folder) {
    console.warn("[startup] migrations folder not found; run `pnpm db:migrate` manually.");
    return report;
  }

  try {
    const result = await migrateDatabase(config, folder);
    report.migrated = result.applied;
    console.info(`[startup] database ready: ${report.database} (${result.durationMs} ms)`);
  } catch (err) {
    console.error(
      `[startup] could not migrate ${report.database}: ${err instanceof Error ? err.message : String(err)}. ` +
        "Run `pnpm db:status` to diagnose."
    );
  }
  return report;
}
