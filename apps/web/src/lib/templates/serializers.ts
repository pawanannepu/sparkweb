import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type Project,
  type PublishedTemplateDetailRow,
  type PublishedTemplateSummaryRow,
  ValidationError,
} from "@spark/db";
import type { ProjectSummaryDto, TemplateDetailDto, TemplateSummaryDto } from "@spark/shared";
import { NextResponse } from "next/server";
import { type OriginDerivationContext, resolveTemplatePreviewUrl } from "./origin";
import { RateLimitError } from "./rate-limit";

export function extractOriginContextFromRequest(req: Request): OriginDerivationContext {
  return {
    requestHost: req.headers.get("host"),
    forwardedHost: req.headers.get("x-forwarded-host"),
    forwardedProto: req.headers.get("x-forwarded-proto"),
  };
}

export function serializeTemplateSummary(
  row: PublishedTemplateSummaryRow,
  originCtx?: OriginDerivationContext
): TemplateSummaryDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    tags: row.tags,
    remixCount: row.remixCount,
    featuredOrder: row.featuredOrder,
    previewStatus: row.previewStatus,
    previewUrl: resolveTemplatePreviewUrl(row.slug, originCtx),
  };
}

export function serializeTemplateDetail(
  row: PublishedTemplateDetailRow,
  originCtx?: OriginDerivationContext
): TemplateDetailDto {
  return {
    ...serializeTemplateSummary(row, originCtx),
    starterPrompt: row.starterPrompt,
    sourceChecksum: row.sourceChecksum,
    fileCount: row.fileCount,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function serializeProjectSummary(project: Project): ProjectSummaryDto {
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    description: project.description ?? null,
    forkedFromProjectId: project.forkedFromProjectId ?? null,
    updatedAt:
      project.updatedAt instanceof Date
        ? project.updatedAt.toISOString()
        : String(project.updatedAt),
  };
}

export function handleTemplateRouteError(err: unknown, fallbackMessage: string): NextResponse {
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      { error: err.message },
      {
        status: 429,
        headers: { "Retry-After": String(err.retryAfterSeconds) },
      }
    );
  }
  if (err instanceof ValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof NotFoundError) {
    return NextResponse.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof ConflictError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }

  const message = err instanceof Error ? err.message : fallbackMessage;
  return NextResponse.json({ error: fallbackMessage, message }, { status: 500 });
}
