import { pingPostgres } from "@spark/db";
import type { DatabaseConnectionConfig } from "@spark/shared";

const TIMEOUT_MS = 15_000;

export type VerifyResult = { ok: true } | { ok: false; error: string };

/** Contacts the real service, so only working credentials are ever saved. */
export async function verifyDatabaseConnection(
  config: DatabaseConnectionConfig,
  deps: { fetchImpl?: typeof fetch; ping?: (url: string) => Promise<void> } = {}
): Promise<VerifyResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const ping = deps.ping ?? pingPostgres;

  try {
    if (config.provider === "neon") {
      await ping(config.connectionString);
      return { ok: true };
    }

    if (config.provider === "supabase") {
      const res = await fetchImpl(`${config.url}/auth/v1/settings`, {
        headers: { apikey: config.anonKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return res.ok
        ? { ok: true }
        : { ok: false, error: `Supabase rejected the URL or key (${res.status})` };
    }

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/sparkweb_check?pageSize=1&key=${encodeURIComponent(config.apiKey)}`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    const message = body?.error?.message ?? `Request failed (${res.status})`;
    // Security rules refusing the read still proves the key and database are real.
    return res.status === 403 && /insufficient permissions/i.test(message)
      ? { ok: true }
      : { ok: false, error: `Firebase: ${message}` };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown error";
    return { ok: false, error: `Could not connect: ${reason}` };
  }
}
