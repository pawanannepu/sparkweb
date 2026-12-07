import { type DatabaseClient, db, syncCuratedTemplates } from "@spark/db";
import { CURATED_TEMPLATES } from "@spark/sandbox/templates";

export async function ensureCuratedTemplatesSeeded(
  database: DatabaseClient = db,
  options?: { force?: boolean }
): Promise<void> {
  await syncCuratedTemplates(database, CURATED_TEMPLATES, options);
}
