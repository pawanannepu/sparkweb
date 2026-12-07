import { customType, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Postgres `bytea`, surfaced as a Uint8Array whichever driver (postgres.js or PGlite) is used. */
export const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType() {
    return "bytea";
  },
  toDriver(value) {
    // A plain Uint8Array: postgres.js infers bytea from it and PGlite accepts it directly.
    return value instanceof Buffer
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : value;
  },
  fromDriver(value) {
    return value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array();
  },
});

/**
 * Binary objects (uploaded reference images, published site bundles, template previews)
 * for deployments without S3/R2, so a single Postgres database is all self-hosting needs.
 * Keys are slash-separated paths, e.g. `deployments/<id>/index.html`.
 */
export const storedObjects = pgTable("stored_objects", {
  key: text("key").primaryKey(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  body: bytea("body").notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

export interface StoredHostRoute {
  deploymentId: string;
  projectId: string;
  artifactKey: string;
  updatedAt: string;
}

/** Hostname → live deployment routing table used by the built-in (non-Cloudflare) host. */
export const hostRoutes = pgTable("host_routes", {
  hostname: text("hostname").primaryKey(),
  route: jsonb("route").$type<StoredHostRoute>().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});
