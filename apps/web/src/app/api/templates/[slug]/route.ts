import { db, getPublishedTemplateBySlug } from "@spark/db";
import type { GetTemplateDetailResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import {
  extractOriginContextFromRequest,
  handleTemplateRouteError,
  serializeTemplateDetail,
} from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const normalizedSlug = slug.toLowerCase().trim();
    const includeFiles = req.nextUrl.searchParams.get("includeFiles") === "true";

    await ensureCuratedTemplatesSeeded(db);

    const template = await getPublishedTemplateBySlug(db, {
      slug: normalizedSlug,
      includeFiles,
    });

    if (!template) {
      return NextResponse.json(
        { error: `Template '${normalizedSlug}' not found` },
        { status: 404 }
      );
    }

    const originCtx = extractOriginContextFromRequest(req);
    const payload: GetTemplateDetailResponse = {
      template: serializeTemplateDetail(template, originCtx),
      ...(includeFiles && template.files ? { files: template.files } : {}),
    };

    return NextResponse.json(payload);
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to load template details");
  }
}
