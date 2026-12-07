import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import type { DatabaseConfig } from "./config";
import { createPostgresClient } from "./connection";
import { DEFAULT_MIGRATIONS_FOLDER, runPostgresMigrations } from "./migrate";

/** Arbitrary constant key for the Postgres advisory lock that serializes migrators. */
const MIGRATION_LOCK_KEY = 728_461_903;

/**
 * Finds the drizzle migrations folder. When this package is bundled into the Next.js
 * server, `import.meta.url` no longer points at the source tree, so the usual monorepo
 * locations relative to the working directory are checked too.
 */
export function findMigrationsFolder(cwd: string = process.cwd()): string | null {
  const candidates = [
    process.env.DB_MIGRATIONS_DIR,
    DEFAULT_MIGRATIONS_FOLDER,
    resolve(cwd, "packages/db/drizzle"),
    resolve(cwd, "../../packages/db/drizzle"),
    resolve(cwd, "../packages/db/drizzle"),
  ].filter((value): value is string => Boolean(value));
  return candidates.find((folder) => existsSync(resolve(folder, "meta/_journal.json"))) ?? null;
}

export interface AutoMigrateResult {
  applied: boolean;
  durationMs: number;
}

/**
 * Applies pending migrations over a single direct connection, holding a session advisory
 * lock so several server instances starting together never migrate concurrently.
 * Already-applied migrations are skipped by drizzle, so this is cheap on every boot.
 */
export async function migrateDatabase(
  config: DatabaseConfig,
  migrationsFolder: string
): Promise<AutoMigrateResult> {
  const started = Date.now();
  // One connection, unpooled: advisory locks are session-scoped and PgBouncer's
  // transaction mode would not keep the session.
  const sql = createPostgresClient(
    { ...config, url: config.migrationUrl },
    { max: 1, prepare: true, onnotice: () => {} }
  );
  try {
    await sql`select pg_advisory_lock(${MIGRATION_LOCK_KEY})`;
    try {
      await runPostgresMigrations(drizzle(sql), migrationsFolder);
    } finally {
      await sql`select pg_advisory_unlock(${MIGRATION_LOCK_KEY})`;
    }
    return { applied: true, durationMs: Date.now() - started };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
