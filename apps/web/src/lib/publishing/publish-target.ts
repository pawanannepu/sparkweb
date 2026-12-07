import {
  type DatabaseClient,
  getDecryptedApiKey,
  getProjectConnection,
  NotFoundError,
} from "@spark/db";
import { type DatabaseConnectionConfig, parseDatabaseConnection } from "@spark/shared";
import { resolveAppMasterEncryptionKey } from "@/lib/ai-provider";

/** Row key for the Vercel token in the encrypted `api_keys` table. */
export const VERCEL_KEY_PROVIDER = "vercel";

export async function getVercelToken(db: DatabaseClient, userId: string): Promise<string | null> {
  try {
    return await getDecryptedApiKey(
      db,
      { userId, provider: VERCEL_KEY_PROVIDER },
      resolveAppMasterEncryptionKey()
    );
  } catch (err) {
    if (err instanceof NotFoundError) return null;
    throw err;
  }
}

/** True when this install serves sites on a public address of its own. */
export function hasPublicSparkwebHosting(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.HOSTING_DRIVER === "cloudflare") return true;
  const domain = env.PLATFORM_DOMAIN?.trim();
  return Boolean(domain) && !domain?.includes("localhost");
}

export async function loadDatabaseConnection(
  db: DatabaseClient,
  projectId: string
): Promise<DatabaseConnectionConfig | null> {
  const stored = await getProjectConnection(db, projectId, resolveAppMasterEncryptionKey());
  if (!stored) return null;
  const parsed = parseDatabaseConnection(stored.provider, JSON.parse(stored.configJson));
  return parsed.ok ? parsed.config : null;
}
