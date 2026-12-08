import type { SnapshotFilesMap } from "@spark/shared";
import { runIsolatedViteBuild } from "@/lib/publishing/build-runner";
import { getArtifactStore } from "@/lib/publishing/deploy-service";
import type { ArtifactStore } from "@/lib/publishing/types";
import { type OriginDerivationContext, resolveIsolatedOrigin } from "@/lib/templates/origin";
import {
  computeInstantPreviewId,
  INSTANT_PREVIEW_PREFIX,
  INSTANT_PREVIEW_STATUS_FILE,
  instantPreviewStoragePrefix,
  isInstantPreviewEnabled,
  resolveInstantPreviewSecret,
} from "./keys";

export type InstantPreviewState = "ready" | "building" | "failed" | "missing" | "disabled";

interface StatusMarker {
  status: "ready" | "failed";
  treeHash: string;
  builtAt: string;
  durationMs: number;
  error?: string;
}

interface BuildJob {
  previewId: string;
  projectId: string;
  treeHash: string;
  files: SnapshotFilesMap;
  /** Settles the promise returned to whoever scheduled this job. */
  settle: () => void;
  settled: Promise<void>;
}

interface QueueState {
  queue: BuildJob[];
  running: Map<string, Promise<void>>;
  /** Latest tree hash requested per project; older queued jobs are skipped. */
  latestByProject: Map<string, string>;
}

/** Builds are CPU-heavy (npm install + vite build), so they run one at a time per server. */
const MAX_CONCURRENT_BUILDS = 1;

const globalForInstantPreview = globalThis as unknown as {
  sparkInstantPreviewQueue?: QueueState;
};

function getQueue(): QueueState {
  globalForInstantPreview.sparkInstantPreviewQueue ??= {
    queue: [],
    running: new Map(),
    latestByProject: new Map(),
  };
  return globalForInstantPreview.sparkInstantPreviewQueue;
}

export function getInstantPreviewId(projectId: string, treeHash: string): string {
  return computeInstantPreviewId(projectId, treeHash, resolveInstantPreviewSecret(process.env));
}

export function resolveInstantPreviewUrl(previewId: string, ctx?: OriginDerivationContext): string {
  return `${resolveIsolatedOrigin(`${INSTANT_PREVIEW_PREFIX}${previewId}`, ctx)}/`;
}

async function readMarker(store: ArtifactStore, previewId: string): Promise<StatusMarker | null> {
  const object = await store
    .getObject(`${instantPreviewStoragePrefix(previewId)}/${INSTANT_PREVIEW_STATUS_FILE}`)
    .catch(() => null);
  if (!object) return null;
  try {
    return JSON.parse(new TextDecoder().decode(object.body)) as StatusMarker;
  } catch {
    return null;
  }
}

export async function getInstantPreviewState(
  projectId: string,
  treeHash: string,
  store: ArtifactStore = getArtifactStore()
): Promise<{ state: InstantPreviewState; previewId: string }> {
  if (!isInstantPreviewEnabled(process.env)) {
    // Disabled can also mean "no secret in production", where computing an id would throw.
    let previewId = "";
    try {
      previewId = getInstantPreviewId(projectId, treeHash);
    } catch {
      // keep the empty id
    }
    return { state: "disabled", previewId };
  }
  const previewId = getInstantPreviewId(projectId, treeHash);
  const queue = getQueue();
  if (queue.running.has(previewId) || queue.queue.some((job) => job.previewId === previewId)) {
    return { state: "building", previewId };
  }
  const marker = await readMarker(store, previewId);
  return { state: marker?.status ?? "missing", previewId };
}

async function runBuild(job: BuildJob, store: ArtifactStore): Promise<void> {
  const prefix = instantPreviewStoragePrefix(job.previewId);
  const started = Date.now();
  let cleanup: (() => Promise<void>) | null = null;
  const writeMarker = (marker: StatusMarker) =>
    store.putObject(
      `${prefix}/${INSTANT_PREVIEW_STATUS_FILE}`,
      new TextEncoder().encode(JSON.stringify(marker)),
      "application/json"
    );

  try {
    // Another request may have finished this exact build while the job waited in the queue.
    if (await readMarker(store, job.previewId)) return;
    const result = await runIsolatedViteBuild(job.files);
    cleanup = result.cleanup;
    if (!result.success || !result.distDir) {
      await writeMarker({
        status: "failed",
        treeHash: job.treeHash,
        builtAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: result.errorMessage ?? "Build failed",
      });
      console.warn(
        `[instant-preview] build failed for ${job.projectId}: ${result.errorMessage ?? "unknown"}`
      );
      return;
    }
    await store.uploadDirectory(prefix, result.distDir);
    // The marker goes last, so "ready" always means every asset is uploaded.
    await writeMarker({
      status: "ready",
      treeHash: job.treeHash,
      builtAt: new Date().toISOString(),
      durationMs: Date.now() - started,
    });
    console.info(
      `[instant-preview] ready for ${job.projectId} in ${Math.round((Date.now() - started) / 1000)}s`
    );
  } catch (err) {
    console.warn("[instant-preview] build error:", err instanceof Error ? err.message : err);
  } finally {
    if (cleanup) await cleanup().catch(() => {});
  }
}

function pump(store: ArtifactStore): void {
  const state = getQueue();
  while (state.running.size < MAX_CONCURRENT_BUILDS && state.queue.length > 0) {
    const job = state.queue.shift();
    if (!job) break;
    // Skip superseded versions (only the latest matters on reload) and duplicate requests
    // that raced past the marker check.
    const superseded = state.latestByProject.get(job.projectId) !== job.treeHash;
    const duplicate = state.running.get(job.previewId);
    if (superseded || duplicate) {
      if (duplicate) void duplicate.then(job.settle);
      else job.settle();
      continue;
    }
    state.running.set(job.previewId, job.settled);
    void runBuild(job, store).finally(() => {
      state.running.delete(job.previewId);
      job.settle();
      pump(store);
    });
  }
}

/**
 * Queues a background build of the snapshot's static preview unless one already exists.
 * Returns a promise that settles when this snapshot's build is done (or skipped), suitable
 * for `after()` so serverless platforms keep the function alive. Never rejects.
 */
export async function scheduleInstantPreviewBuild(
  params: { projectId: string; treeHash: string; files: SnapshotFilesMap },
  store: ArtifactStore = getArtifactStore()
): Promise<void> {
  if (!isInstantPreviewEnabled(process.env)) return;
  if (Object.keys(params.files).length === 0 || !params.files["package.json"]) return;

  const state = getQueue();
  const previewId = getInstantPreviewId(params.projectId, params.treeHash);
  state.latestByProject.set(params.projectId, params.treeHash);

  const running = state.running.get(previewId);
  if (running) return running;
  const queued = state.queue.find((job) => job.previewId === previewId);
  if (queued) return queued.settled;
  if (await readMarker(store, previewId)) return;

  let settle: () => void = () => {};
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });
  state.queue.push({ previewId, ...params, settle, settled });
  pump(store);
  return settled;
}
