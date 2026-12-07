import { db, remixTemplateToProject } from "@spark/db";
import { STARTER_TEMPLATE_FILES } from "@spark/sandbox";
import type { RemixTemplateResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runWithCreationIdempotencyAndRateLimit } from "@/lib/templates/rate-limit";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import { handleTemplateRouteError, serializeProjectSummary } from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { slug } = await params;
    const normalizedSlug = slug.toLowerCase().trim();

    await ensureCuratedTemplatesSeeded(db);

    const payload = await runWithCreationIdempotencyAndRateLimit<RemixTemplateResponse>({
      userId: user.id,
      route: "POST:/api/templates/[slug]/remix",
      slug: normalizedSlug,
      rawIdempotencyKey: req.headers.get("idempotency-key"),
      execute: async () => {
        const result = await remixTemplateToProject(db, {
          slug: normalizedSlug,
          userId: user.id,
          fallbackFiles: STARTER_TEMPLATE_FILES,
        });
        return {
          project: serializeProjectSummary(result.project),
          redirectUrl: `/projects/${result.project.id}`,
        };
      },
    });

    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to remix template");
  }
}
