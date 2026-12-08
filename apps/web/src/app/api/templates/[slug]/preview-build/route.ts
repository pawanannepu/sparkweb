import { db } from "@spark/db";
import type { TemplatePreviewBuildResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { resolveTemplatePreviewUrl } from "@/lib/templates/origin";
import { ensureTemplatePreviewBundle } from "@/lib/templates/preview-builder";
import { consumeCreationRateLimit } from "@/lib/templates/rate-limit";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import {
  extractOriginContextFromRequest,
  handleTemplateRouteError,
} from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  // A failed preview rebuilds on every call, so anonymous callers could keep the build
  // runner busy; the gallery already warms previews on page load for everyone else.
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Sign in to build template previews" }, { status: 401 });
  }

  try {
    consumeCreationRateLimit(`preview-build:${user.id}`);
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
