import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * Env files read by CLI tools (drizzle-kit, scripts) that Next.js does not start.
 * Earlier files win: Node's loader never overrides a variable that is already set,
 * so values from the shell always take precedence.
 */
export const ENV_FILE_CANDIDATES = [
  "apps/web/.env.local",
  "apps/web/.env",
  ".env.local",
  ".env",
].map((file) => resolve(repoRoot, file));

export function loadEnvFiles(files: readonly string[] = ENV_FILE_CANDIDATES): string[] {
  const loaded: string[] = [];
  for (const file of files) {
    if (!existsSync(file)) continue;
    process.loadEnvFile(file);
    loaded.push(file);
  }
  return loaded;
}
