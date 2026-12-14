import type { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { type DatabaseConfig, resolveDatabaseConfig } from "./config";
import { createPostgresClient } from "./connection";
import * as schema from "./schema/index";

export const databaseConfig: DatabaseConfig = resolveDatabaseConfig(process.env);

const globalForDb = globalThis as unknown as {
  conn: postgres.Sql | undefined;
};

// Next.js bundles pages and route handlers separately, so one production process evaluates this
// module more than once. The global keeps every copy on the same pool; otherwise each would open
// its own and DATABASE_POOL_MAX would not be a per-process limit.
// Postgres.js connects lazily, so importing this module never opens a socket.
const conn = globalForDb.conn ?? createPostgresClient(databaseConfig);
globalForDb.conn = conn;

export const db = drizzle(conn, { schema });

export function createPgliteDatabase(client: PGlite): PgliteDatabase<typeof schema> {
  return drizzlePglite(client, { schema });
}
