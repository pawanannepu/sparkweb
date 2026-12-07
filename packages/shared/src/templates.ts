import { z } from "zod";
import type { SnapshotFilesMap } from "./index";

export const TEMPLATE_CATEGORIES = ["landing", "dashboard", "booking", "internal_tool"] as const;
export const TemplateCategorySchema = z.enum(TEMPLATE_CATEGORIES);
export type TemplateCategory = z.infer<typeof TemplateCategorySchema>;

export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  landing: "Landing Page",
  dashboard: "Admin Dashboard",
  booking: "Booking System",
  internal_tool: "Internal Tool",
};

export const TEMPLATE_PREVIEW_STATUSES = ["pending", "ready", "failed"] as const;
export const TemplatePreviewStatusSchema = z.enum(TEMPLATE_PREVIEW_STATUSES);
export type TemplatePreviewStatus = z.infer<typeof TemplatePreviewStatusSchema>;

export const DEFAULT_TEMPLATE_PAGE_LIMIT = 24;
export const MAX_TEMPLATE_PAGE_LIMIT = 50;
export const DEFAULT_PROJECT_NAME = "Untitled Project";
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

export interface CuratedTemplateDefinition {
  slug: string;
  name: string;
  description: string;
  category: TemplateCategory;
  tags: string[];
  starterPrompt: string;
  featuredOrder: number;
  files: SnapshotFilesMap;
  sourceChecksum: string;
}

export interface TemplateSummaryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: TemplateCategory;
  tags: string[];
  remixCount: number;
  featuredOrder: number;
  previewStatus: TemplatePreviewStatus;
  previewUrl: string;
}

export interface TemplateDetailDto extends TemplateSummaryDto {
  starterPrompt: string;
  sourceChecksum: string;
  fileCount: number;
  updatedAt: string;
}

export interface ProjectSummaryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  forkedFromProjectId: string | null;
  updatedAt: string;
}

export interface ForkedFromTemplateDto {
  id: string;
  name: string;
  slug: string;
  starterPrompt: string | null;
}

export interface ProjectHydrationSnapshotDto {
  id: string;
  treeHash: string;
  tag: string | null;
  trigger: string;
  files: SnapshotFilesMap;
}

/** A static build of the current snapshot that can be shown without booting WebContainers. */
export interface InstantPreviewDto {
  url: string;
  treeHash: string;
}

export interface ProjectHydrationResponse {
  project: ProjectSummaryDto;
  currentSnapshot: ProjectHydrationSnapshotDto | null;
  /** Present when the current snapshot's static preview is built and ready to serve. */
  instantPreview?: InstantPreviewDto | null;
  activeBranchId: string | null;
  defaultThreadId: string | null;
  forkedFromTemplate: ForkedFromTemplateDto | null;
}

export interface ListTemplatesResponse {
  templates: TemplateSummaryDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface GetTemplateDetailResponse {
  template: TemplateDetailDto;
  files?: SnapshotFilesMap;
}

export interface RemixTemplateResponse {
  project: ProjectSummaryDto;
  redirectUrl: string;
}

export interface ListProjectsResponse {
  projects: ProjectSummaryDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateProjectResponse {
  project: ProjectSummaryDto;
  redirectUrl: string;
}

export interface TemplatePreviewBuildResponse {
  previewStatus: TemplatePreviewStatus;
  previewUrl: string;
  errorMessage?: string;
}

export const ListTemplatesQuerySchema = z.object({
  category: TemplateCategorySchema.optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_TEMPLATE_PAGE_LIMIT)
    .default(DEFAULT_TEMPLATE_PAGE_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

export const ListProjectsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_TEMPLATE_PAGE_LIMIT)
    .default(DEFAULT_TEMPLATE_PAGE_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

export const CreateProjectBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Project name cannot be empty")
    .max(120, "Project name cannot exceed 120 characters")
    .optional(),
  description: z.string().trim().max(500, "Description cannot exceed 500 characters").optional(),
  /** `auto` marks a placeholder name (e.g. derived from the first prompt) that may be replaced by an AI title. */
  nameSource: z.enum(["auto", "user"]).optional(),
});

export const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(1, "Idempotency-Key cannot be empty")
  .max(MAX_IDEMPOTENCY_KEY_LENGTH, "Idempotency-Key cannot exceed 128 characters");
