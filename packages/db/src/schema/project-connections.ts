import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./projects";

/** One external database per project. The config is AES-256-GCM encrypted JSON. */
export const projectConnections = pgTable("project_connections", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  encryptedConfig: text("encrypted_config").notNull(),
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  hint: text("hint").notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});
