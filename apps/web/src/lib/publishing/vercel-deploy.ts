import {
  activateDeployment,
  type DatabaseClient,
  db,
  failDeployment,
  markDeploymentBuilding,
} from "@spark/db";
import type { SnapshotFilesMap } from "@spark/shared";
import { prepareProductionFiles } from "./strip-builder";
import type { VercelClient, VercelFile } from "./vercel-client";

const POLL_INTERVAL_MS = 4_000;
const BUILD_TIMEOUT_MS = 8 * 60_000;
const FINAL_STATES = new Set(["READY", "ERROR", "CANCELED"]);

export function vercelProjectName(subdomain: string, projectId: string): string {
  return `${subdomain.slice(0, 80)}-${projectId.slice(0, 6)}`.toLowerCase();
}

/** Production source files only: builder scripts and local env files never leave sparkweb. */
export function toVercelFiles(snapshotFiles: SnapshotFilesMap): VercelFile[] {
  return Object.entries(prepareProductionFiles(snapshotFiles))
    .filter(([path]) => !/(^|\/)(\.env[^/]*|node_modules)(\/|$)/.test(path))
    .map(([file, entry]) => ({
      file,
      data: entry.content,
      encoding: entry.isBinary ? "base64" : "utf-8",
    }));
}

export interface VercelDeploymentParams {
  projectId: string;
  deploymentId: string;
  subdomain: string;
  snapshotFiles: SnapshotFilesMap;
  env: Record<string, string>;
  client: VercelClient;
  database?: DatabaseClient;
  sleep?: (ms: number) => Promise<void>;
}

/** Deploys a snapshot to Vercel and records the outcome Vercel actually reports. */
export async function executeVercelDeployment(params: VercelDeploymentParams): Promise<void> {
  const database = params.database ?? db;
  const sleep = params.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const startedAt = Date.now();
  const { client } = params;

  const fail = (errorMessage: string, buildLogs = errorMessage) =>
    failDeployment(database, {
      deploymentId: params.deploymentId,
      buildLogs,
      buildDurationMs: Date.now() - startedAt,
      errorMessage,
    });

  try {
    await markDeploymentBuilding(database, { deploymentId: params.deploymentId });

    const name = vercelProjectName(params.subdomain, params.projectId);
    const project = await client.ensureProject(name);
    await client.setEnv(project.id, params.env);

    let state = await client.createDeployment({
      name,
      projectId: project.id,
      files: toVercelFiles(params.snapshotFiles),
    });

    for (let waited = 0; !FINAL_STATES.has(state.readyState); waited += POLL_INTERVAL_MS) {
      if (waited >= BUILD_TIMEOUT_MS) {
        await fail("Timed out waiting for Vercel to finish the build");
        return;
      }
      await sleep(POLL_INTERVAL_MS);
      state = await client.getDeployment(state.id, project.id);
    }

    const buildLogs = await client.getBuildLog(state.id).catch(() => "");

    if (state.readyState !== "READY") {
      await fail(state.errorMessage ?? `Vercel build ${state.readyState.toLowerCase()}`, buildLogs);
      return;
    }

    const url = await client.getProductionUrl(project.id);
    await activateDeployment(database, {
      projectId: params.projectId,
      deploymentId: params.deploymentId,
      buildLogs,
      buildDurationMs: Date.now() - startedAt,
      artifactKey: null,
      deploymentUrl: url ?? `https://${state.url}`,
      providerProjectId: project.id,
      providerDeploymentId: state.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected Vercel deployment error";
    await fail(message).catch(() => {});
  }
}
