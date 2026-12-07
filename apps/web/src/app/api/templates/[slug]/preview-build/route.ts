import { db } from "@spark/db";
import type { TemplatePreviewBuildResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { resolveTemplatePreviewUrl } from "@/lib/templates/origin";
import { ensureTemplatePreviewBundle } from "@/lib/templates/preview-builder";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import {
  extractOriginContextFromRequest,
  handleTemplateRouteError,
} from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const normalizedSlug = slug.toLowerCase().trim();

    await ensureCuratedTemplatesSeeded(db);

    const outcome = await ensureTemplatePreviewBundle({
      slug: normalizedSlug,
      database: db,
    });

    const originCtx = extractOriginContextFromRequest(req);
    const payload: TemplatePreviewBuildResponse = {
      previewStatus: outcome.previewStatus,
      previewUrl: resolveTemplatePreviewUrl(normalizedSlug, originCtx),
      ...(outcome.errorMessage ? { errorMessage: outcome.errorMessage } : {}),
    };

    if (outcome.previewStatus === "failed") {
      return NextResponse.json(payload, { status: 500 });
    }

    return NextResponse.json(payload);
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to build template preview");
  }
}
