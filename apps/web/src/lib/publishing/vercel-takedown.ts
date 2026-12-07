import {
  ConflictError,
  type DatabaseClient,
  getVercelDeploymentState,
  ValidationError,
} from "@spark/db";
import { getVercelToken } from "./publish-target";
import { createVercelClient } from "./vercel-client";

/** Removes this project's sites from the user's Vercel account, if it has any. */
export async function takeDownVercelSite(
  db: DatabaseClient,
  params: { projectId: string; userId: string }
): Promise<void> {
  const { vercelProjectIds, isBuilding } = await getVercelDeploymentState(db, params);
  if (vercelProjectIds.length === 0) return;
  if (isBuilding) {
    throw new ConflictError("Wait for the current deployment to finish first");
  }
  const token = await getVercelToken(db, params.userId);
  if (!token) {
    throw new ValidationError("Reconnect your Vercel account so the live site can be removed");
  }
  const client = createVercelClient(token);
  await Promise.all(vercelProjectIds.map((id) => client.deleteProject(id)));
}
