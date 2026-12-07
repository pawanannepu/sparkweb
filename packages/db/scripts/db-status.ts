/**
 * `pnpm db:status`: checks that DATABASE_URL works and reports what the app will use.
 * Pass `--migrate` to apply pending migrations afterwards. Never prints credentials.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { findMigrationsFolder, migrateDatabase } from "../src/auto-migrate";
import { DatabaseConfigError, describeDatabaseTarget, resolveDatabaseConfig } from "../src/config";
import { loadEnvFiles } from "../src/load-env";

interface Journal {
  entries: Array<{ tag: string }>;
}

function fail(message: string): never {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function hint(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/password authentication failed/i.test(text))
    return "Wrong password. Copy the connection string again from the Neon console (Connect button).";
  if (/ENOTFOUND|getaddrinfo/i.test(text))
    return "Host not found. Check the hostname in DATABASE_URL.";
  if (/ECONNREFUSED/i.test(text))
    return "Connection refused. Is Postgres running, or should DATABASE_URL point at Neon?";
  if (/does not exist/i.test(text))
    return "The database name at the end of the URL does not exist.";
  if (/timeout/i.test(text))
    return "Timed out. A firewall or VPN may block port 5432, or an IP allowlist is set in Neon.";
  return text;
}

async function main() {
  const loaded = loadEnvFiles();
  let config: ReturnType<typeof resolveDatabaseConfig>;
  try {
    config = resolveDatabaseConfig(process.env);
  } catch (err) {
    fail(err instanceof DatabaseConfigError ? err.message : String(err));
  }

  console.log(
    `Env files: ${loaded.length ? loaded.map((f) => f.replace(`${process.cwd()}/`, "")).join(", ") : "none"}`
  );
  if (config.usingLocalDefault) {
    console.log("DATABASE_URL is not set; using the local default (localhost:5432/sparkweb).");
  }
  console.log(`Target:    ${describeDatabaseTarget(config)}`);
  if (config.migrationUrl !== config.url) {
    console.log(`Migrations: direct host ${new URL(config.migrationUrl).hostname}`);
  }

  const sql = postgres(config.url, { ...config.options, max: 1, onnotice: () => {} });
  try {
    const coldStart = Date.now();
    const [info] = await sql<{ version: string; db: string }[]>`
      select current_setting('server_version') as version, current_database() as db`;
    const firstMs = Date.now() - coldStart;

    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = Date.now();
      await sql`select 1`;
      samples.push(Date.now() - t);
    }
    samples.sort((a, b) => a - b);

    console.log(`Connected: Postgres ${info?.version} · database "${info?.db}"`);
    console.log(
      `Latency:   first query ${firstMs} ms (includes TLS + any cold start), then median ${samples[2]} ms per round trip`
    );

    const folder = findMigrationsFolder();
    if (!folder) fail("Could not find packages/db/drizzle.");
    const journal = JSON.parse(
      readFileSync(resolve(folder, "meta/_journal.json"), "utf8")
    ) as Journal;
    let appliedCount = 0;
    try {
      const rows = await sql<
        { n: number }[]
      >`select count(*)::int as n from drizzle.__drizzle_migrations`;
      appliedCount = rows[0]?.n ?? 0;
    } catch {
      appliedCount = 0;
    }
    const pending = journal.entries.length - appliedCount;
    console.log(
      `Schema:    ${appliedCount}/${journal.entries.length} migrations applied${pending > 0 ? ` (${pending} pending)` : ""}`
    );

    if (process.argv.includes("--migrate") && pending > 0) {
      await sql.end();
      const result = await migrateDatabase(config, folder);
      console.log(`Migrated:  applied ${pending} migration(s) in ${result.durationMs} ms`);
    } else if (pending > 0) {
      console.log("\nRun `pnpm db:migrate` (or just start the app: it migrates on boot).");
    }
    console.log("\n✓ Database is reachable.");
  } catch (err) {
    fail(hint(err));
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

void main();
