import { db, getProjectHydration } from "@spark/db";
import { upgradeLegacyDbTemplate } from "@spark/sandbox";
import type { ProjectHydrationResponse } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { DEMO_PROJECT_ID, DEMO_USER, ensureDemoProject, getCurrentUser } from "@/lib/auth";
import { resolveInstantPreviewForHydration } from "@/lib/instant-preview";
import { deleteProjectWithHostingCleanup } from "@/lib/publishing";
import { handlePublishingRouteError } from "@/lib/publishing/serializers";
import { takeDownVercelSite } from "@/lib/publishing/vercel-takedown";
import { handleTemplateRouteError, serializeProjectSummary } from "@/lib/templates/serializers";
import { isValidUuid } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;

  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidUuid(projectId)) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  try {
    if (projectId === DEMO_PROJECT_ID && user.id === DEMO_USER.id) {
      await ensureDemoProject(user.id, db);
    }

    const hydrated = await getProjectHydration(db, {
      projectId,
      userId: user.id,
    });

    const payload: ProjectHydrationResponse = {
      project: serializeProjectSummary(hydrated.project),
      currentSnapshot: hydrated.currentSnapshot
        ? {
            id: hydrated.currentSnapshot.id,
            treeHash: hydrated.currentSnapshot.treeHash,
            tag: hydrated.currentSnapshot.tag,
            trigger: hydrated.currentSnapshot.trigger,
            files: upgradeLegacyDbTemplate(hydrated.currentSnapshot.files),
          }
        : null,
      instantPreview: await resolveInstantPreviewForHydration(projectId, hydrated.currentSnapshot, {
        requestHost: req.headers.get("host"),
        forwardedHost: req.headers.get("x-forwarded-host"),
        forwardedProto: req.headers.get("x-forwarded-proto"),
      }),
      activeBranchId: hydrated.project.activeBranchId ?? null,
      defaultThreadId: hydrated.defaultThreadId,
      forkedFromTemplate: hydrated.forkedFromTemplate,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to load project");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;

  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidUuid(projectId)) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  try {
    await takeDownVercelSite(db, { projectId, userId: user.id });
    const result = await deleteProjectWithHostingCleanup({
      projectId,
      userId: user.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handlePublishingRouteError(err, "Failed to delete project");
  }
}
