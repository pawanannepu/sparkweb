import { db, syncCuratedTemplates } from "@spark/db";
import { CURATED_TEMPLATES } from "@spark/sandbox/templates";

async function main() {
  await syncCuratedTemplates(db, CURATED_TEMPLATES, { force: true });
  console.log(`Synced ${CURATED_TEMPLATES.length} curated templates.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to sync curated templates:", err);
  process.exit(1);
});
