import { readFile } from "node:fs/promises";
import {
  type DatabaseClient,
  deleteHostRoute,
  deleteStoredObject,
  deleteStoredObjectsByPrefix,
  getHostRoute,
  getStoredObject,
  putHostRoute,
  putStoredObject,
} from "@spark/db";
import type { HostRouteRecord } from "@spark/shared";
import { collectFilesRecursively, inferContentType, normalizeArtifactKey } from "./artifact-store";
import type {
  ArtifactObject,
  ArtifactStore,
  ArtifactUploadSummary,
  CustomHostnameRegistration,
  HostingAdapter,
} from "./types";

const UPLOAD_CONCURRENCY = 6;
const DEFAULT_CACHE_BYTES = 48 * 1024 * 1024;
const MAX_CACHEABLE_OBJECT_BYTES = 4 * 1024 * 1024;

/** Byte-bounded LRU so hot published assets do not pay a database round trip per request. */
class ObjectCache {
  private readonly entries = new Map<string, ArtifactObject>();
  private bytes = 0;

  constructor(private readonly maxBytes: number) {}

  get(key: string): ArtifactObject | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit;
  }

  set(key: string, value: ArtifactObject): void {
    if (value.size > MAX_CACHEABLE_OBJECT_BYTES || this.maxBytes <= 0) return;
    this.delete(key);
    this.entries.set(key, value);
    this.bytes += value.size;
    for (const [oldKey, oldValue] of this.entries) {
      if (this.bytes <= this.maxBytes) break;
      this.entries.delete(oldKey);
      this.bytes -= oldValue.size;
    }
  }

  delete(key: string): void {
    const existing = this.entries.get(key);
    if (!existing) return;
    this.entries.delete(key);
    this.bytes -= existing.size;
  }

  deletePrefix(folder: string): void {
    for (const key of [...this.entries.keys()]) {
      if (key.startsWith(folder)) this.delete(key);
    }
  }
}

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await task(item);
    }
  });
  await Promise.all(workers);
}

/**
 * Stores artifacts in the `stored_objects` table, so Postgres (e.g. Neon) is the only
 * infrastructure a self-hosted install needs. `legacy` serves objects written by the old
 * local-disk store before this driver existed.
 */
export class DatabaseArtifactStore implements ArtifactStore {
  private readonly cache: ObjectCache;

  constructor(
    private readonly database: DatabaseClient,
    private readonly options: { legacy?: ArtifactStore; cacheBytes?: number } = {}
  ) {
    this.cache = new ObjectCache(options.cacheBytes ?? DEFAULT_CACHE_BYTES);
  }

  async putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
    const normalized = normalizeArtifactKey(key);
    await putStoredObject(this.database, { key: normalized, body, contentType });
    this.cache.delete(normalized);
  }

  async uploadDirectory(prefix: string, localDirPath: string): Promise<ArtifactUploadSummary> {
    const normalizedPrefix = normalizeArtifactKey(prefix).replace(/\/+$/, "");
    const files = await collectFilesRecursively(localDirPath);
    let totalBytes = 0;
    await runWithConcurrency(files, UPLOAD_CONCURRENCY, async (file) => {
      const body = new Uint8Array(await readFile(file.fullPath));
      totalBytes += body.byteLength;
      await this.putObject(
        `${normalizedPrefix}/${file.relativePath}`,
        body,
        inferContentType(file.relativePath)
      );
    });
    return { fileCount: files.length, totalBytes };
  }

  async getObject(key: string): Promise<ArtifactObject | null> {
    const normalized = normalizeArtifactKey(key);
    const cached = this.cache.get(normalized);
    if (cached) return cached;

    const row = await getStoredObject(this.database, normalized);
    if (row) {
      const object: ArtifactObject = {
        body: row.body,
        contentType: row.contentType || inferContentType(normalized),
        size: row.size,
      };
      this.cache.set(normalized, object);
      return object;
    }
    return this.options.legacy ? this.options.legacy.getObject(normalized).catch(() => null) : null;
  }

  async deleteObject(key: string): Promise<void> {
    const normalized = normalizeArtifactKey(key);
    await deleteStoredObject(this.database, normalized);
    this.cache.delete(normalized);
    await this.options.legacy?.deleteObject?.(normalized).catch(() => {});
  }

  async deletePrefix(prefix: string): Promise<void> {
    const normalized = normalizeArtifactKey(prefix).replace(/\/+$/, "");
    await deleteStoredObjectsByPrefix(this.database, normalized);
    this.cache.deletePrefix(`${normalized}/`);
    await this.options.legacy?.deletePrefix(normalized).catch(() => {});
  }
}

function normalizeHostKey(hostname: string): string {
  return hostname.toLowerCase().trim().replace(/:\d+$/, "");
}

/**
 * Keeps hostname → deployment routes in the `host_routes` table so every app instance
 * (and every restart) serves the same published sites. Custom hostnames are accepted
 * immediately, as with the local driver; TLS is the reverse proxy's job when self-hosting.
 */
export class DatabaseHostingAdapter implements HostingAdapter {
  constructor(
    private readonly database: DatabaseClient,
    private readonly options: { legacy?: HostingAdapter } = {}
  ) {}

  async putRoute(hostname: string, route: HostRouteRecord): Promise<void> {
    await putHostRoute(this.database, { hostname: normalizeHostKey(hostname), route });
  }

  async getRoute(hostname: string): Promise<HostRouteRecord | null> {
    const key = normalizeHostKey(hostname);
    const route = await getHostRoute(this.database, key);
    if (route) return route;
    return this.options.legacy ? this.options.legacy.getRoute(key).catch(() => null) : null;
  }

  async deleteRoute(hostname: string): Promise<void> {
    const key = normalizeHostKey(hostname);
    await deleteHostRoute(this.database, key);
    await this.options.legacy?.deleteRoute(key).catch(() => {});
  }

  async syncCustomHostname(hostname: string): Promise<CustomHostnameRegistration> {
    return {
      providerHostnameId: `db-hostname:${normalizeHostKey(hostname)}`,
      sslStatus: "active",
      failureReason: null,
    };
  }

  async getCustomHostnameStatus(providerHostnameId: string): Promise<CustomHostnameRegistration> {
    return { providerHostnameId, sslStatus: "active", failureReason: null };
  }

  async deleteCustomHostname(_providerHostnameId: string): Promise<void> {}
}
