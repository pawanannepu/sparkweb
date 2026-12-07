import { eq, sql } from "drizzle-orm";
import type { DatabaseClient } from "./queries";
import { hostRoutes, type StoredHostRoute, storedObjects } from "./schema/storage";

type Database = DatabaseClient;

export interface StoredObjectData {
  body: Uint8Array;
  contentType: string;
  size: number;
}

export async function putStoredObject(
  database: Database,
  params: { key: string; body: Uint8Array; contentType: string }
): Promise<void> {
  const now = new Date();
  await database
    .insert(storedObjects)
    .values({
      key: params.key,
      body: params.body,
      contentType: params.contentType,
      size: params.body.byteLength,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: storedObjects.key,
      set: {
        body: params.body,
        contentType: params.contentType,
        size: params.body.byteLength,
        updatedAt: now,
      },
    });
}

export async function getStoredObject(
  database: Database,
  key: string
): Promise<StoredObjectData | null> {
  const [row] = await database
    .select({
      body: storedObjects.body,
      contentType: storedObjects.contentType,
      size: storedObjects.size,
    })
    .from(storedObjects)
    .where(eq(storedObjects.key, key))
    .limit(1);
  return row ?? null;
}

export async function deleteStoredObject(database: Database, key: string): Promise<void> {
  await database.delete(storedObjects).where(eq(storedObjects.key, key));
}

/** Deletes every object under `prefix/` (the prefix itself is treated as a folder). */
export async function deleteStoredObjectsByPrefix(
  database: Database,
  prefix: string
): Promise<number> {
  const folder = `${prefix.replace(/\/+$/, "")}/`;
  // starts_with avoids LIKE wildcard escaping for keys containing % or _.
  const deleted = await database
    .delete(storedObjects)
    .where(sql`starts_with(${storedObjects.key}, ${folder})`)
    .returning({ key: storedObjects.key });
  return deleted.length;
}

export async function putHostRoute(
  database: Database,
  params: { hostname: string; route: StoredHostRoute }
): Promise<void> {
  const now = new Date();
  await database
    .insert(hostRoutes)
    .values({ hostname: params.hostname, route: params.route, updatedAt: now })
    .onConflictDoUpdate({
      target: hostRoutes.hostname,
      set: { route: params.route, updatedAt: now },
    });
}

export async function getHostRoute(
  database: Database,
  hostname: string
): Promise<StoredHostRoute | null> {
  const [row] = await database
    .select({ route: hostRoutes.route })
    .from(hostRoutes)
    .where(eq(hostRoutes.hostname, hostname))
    .limit(1);
  return row?.route ?? null;
}

export async function deleteHostRoute(database: Database, hostname: string): Promise<void> {
  await database.delete(hostRoutes).where(eq(hostRoutes.hostname, hostname));
}
