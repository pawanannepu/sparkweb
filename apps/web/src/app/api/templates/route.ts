import { db, listPublishedTemplates } from "@spark/db";
import { ListTemplatesQuerySchema, type ListTemplatesResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import {
  extractOriginContextFromRequest,
  handleTemplateRouteError,
  serializeTemplateSummary,
} from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rawParams = {
      category: req.nextUrl.searchParams.get("category") ?? undefined,
      q: req.nextUrl.searchParams.get("q") ?? undefined,
      limit: req.nextUrl.searchParams.get("limit") ?? undefined,
      offset: req.nextUrl.searchParams.get("offset") ?? undefined,
    };

    const parsed = ListTemplatesQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid template query parameters" },
        { status: 400 }
      );
    }

    await ensureCuratedTemplatesSeeded(db);

    const result = await listPublishedTemplates(db, parsed.data);
    const originCtx = extractOriginContextFromRequest(req);

    const payload: ListTemplatesResponse = {
      templates: result.items.map((item) => serializeTemplateSummary(item, originCtx)),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to load template catalog");
  }
}
