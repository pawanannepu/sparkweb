import { defineConfig } from "drizzle-kit";
import { resolveDatabaseConfig } from "./src/config";
import { loadEnvFiles } from "./src/load-env";

loadEnvFiles();

// Migrations need a direct (non-pooled) connection; on Neon this is derived automatically
// from a pooled DATABASE_URL unless DATABASE_URL_UNPOOLED is set.
const config = resolveDatabaseConfig(process.env);

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: config.migrationUrl,
  },
});
