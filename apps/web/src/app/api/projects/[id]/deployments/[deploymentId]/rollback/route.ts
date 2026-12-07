import {
  and,
  createDeployment,
  db,
  eq,
  getDeploymentById,
  getProjectDomain,
  rollbackToDeployment,
  snapshots,
  ValidationError,
} from "@spark/db";
import { toAppEnv } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getHostingAdapter, syncRoutesForDomain } from "@/lib/publishing";
import { getVercelToken, loadDatabaseConnection } from "@/lib/publishing/publish-target";
import { handlePublishingRouteError, serializeDeployment } from "@/lib/publishing/serializers";
import { createVercelClient } from "@/lib/publishing/vercel-client";
import { executeVercelDeployment } from "@/lib/publishing/vercel-deploy";
import { isValidUuid } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; deploymentId: string }> }
) {
  const { id: projectId, deploymentId } = await params;

  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidUuid(projectId) || !isValidUuid(deploymentId)) {
    return NextResponse.json({ error: "Invalid project or deployment ID" }, { status: 400 });
  }

  try {
    const target = await getDeploymentById(db, { projectId, deploymentId, userId: user.id });
    if (target.provider === "vercel") {
      return await redeployToVercel(projectId, user.id, target);
    }

    const { deployment, domain } = await rollbackToDeployment(db, {
      projectId,
      userId: user.id,
      targetDeploymentId: deploymentId,
    });

    const hostingAdapter = getHostingAdapter();
    await syncRoutesForDomain(hostingAdapter, domain, {
      deploymentId: deployment.id,
      projectId,
      artifactKey: deployment.artifactKey ?? "",
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      deployment: serializeDeployment(deployment),
      activeDeploymentId: deployment.id,
    });
  } catch (err) {
    return handlePublishingRouteError(err, "Failed to roll back deployment");
  }
}

/** Vercel rollback builds the earlier snapshot again, so it works even after unpublishing. */
async function redeployToVercel(
  projectId: string,
  userId: string,
  target: { id: string; snapshotId: string | null }
) {
  const token = await getVercelToken(db, userId);
  if (!token) throw new ValidationError("Connect your Vercel account to roll back");

  const rows = target.snapshotId
    ? await db
        .select()
        .from(snapshots)
        .where(and(eq(snapshots.id, target.snapshotId), eq(snapshots.projectId, projectId)))
        .limit(1)
    : [];
  const snapshot = rows[0];
  if (!snapshot) throw new ValidationError("The version behind that release no longer exists");

  const connection = await loadDatabaseConnection(db, projectId);
  const deployment = await createDeployment(db, {
    projectId,
    userId,
    snapshotId: snapshot.id,
    provider: "vercel",
    trigger: "rollback",
    promotedFromDeploymentId: target.id,
  });
  const domain = await getProjectDomain(db, { projectId, userId });
  if (!domain) throw new ValidationError("Project domain record not initialized");

  void executeVercelDeployment({
    projectId,
    deploymentId: deployment.id,
    subdomain: domain.subdomain,
    snapshotFiles: snapshot.files,
    env: connection ? toAppEnv(connection) : {},
    client: createVercelClient(token),
  });

  return NextResponse.json(
    { deployment: serializeDeployment(deployment), activeDeploymentId: null },
    { status: 202 }
  );
}
