import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";

export const templateCategoryEnum = ["landing", "dashboard", "booking", "internal_tool"] as const;
export type TemplateCategoryRecord = (typeof templateCategoryEnum)[number];

export const templatePreviewStatusEnum = ["pending", "ready", "failed"] as const;
export type TemplatePreviewStatusRecord = (typeof templatePreviewStatusEnum)[number];

export const templateProfiles = pgTable(
  "template_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .unique()
      .references(() => projects.id, { onDelete: "cascade" }),
    category: text("category").$type<TemplateCategoryRecord>().notNull(),
    tags: jsonb("tags").$type<string[]>().default([]).notNull(),
    starterPrompt: text("starter_prompt").notNull(),
    previewArtifactKey: text("preview_artifact_key"),
    previewStatus: text("preview_status")
      .$type<TemplatePreviewStatusRecord>()
      .default("pending")
      .notNull(),
    remixCount: integer("remix_count").default(0).notNull(),
    featuredOrder: integer("featured_order").default(0).notNull(),
    isPublished: boolean("is_published").default(true).notNull(),
    sourceChecksum: text("source_checksum").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    index("template_profiles_published_featured_idx").on(table.isPublished, table.featuredOrder),
    index("template_profiles_category_idx").on(table.category),
  ]
);

export const templateProfilesRelations = relations(templateProfiles, ({ one }) => ({
  project: one(projects, {
    fields: [templateProfiles.projectId],
    references: [projects.id],
    relationName: "projectTemplateProfile",
  }),
}));
