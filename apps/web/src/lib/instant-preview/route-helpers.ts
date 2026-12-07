import { upgradeLegacyDbTemplate } from "@spark/sandbox";
import type { InstantPreviewDto, SnapshotFilesMap } from "@spark/shared";
import { after } from "next/server";
import type { OriginDerivationContext } from "@/lib/templates/origin";
import {
  getInstantPreviewState,
  resolveInstantPreviewUrl,
  scheduleInstantPreviewBuild,
} from "./builder";
import { isInstantPreviewEnabled } from "./keys";

export interface InstantPreviewSnapshotInput {
  treeHash: string;
  files: SnapshotFilesMap;
  trigger?: string | null;
  message?: string | null;
}

/** Unverified snapshots (self-healing gave up) and empty starters never get a fast preview. */
export function isSnapshotEligibleForInstantPreview(
  snapshot: InstantPreviewSnapshotInput
): boolean {
  if (snapshot.trigger === "initial") return false;
  if (snapshot.message?.startsWith("[Unverified")) return false;
  return Object.keys(snapshot.files).length > 0 && Boolean(snapshot.files["package.json"]);
}

/** Runs `task` after the response is sent; falls back to fire-and-forget outside a request. */
function runAfterResponse(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task().catch(() => {});
  }
}

/** Queues the static preview build for a freshly saved snapshot, after the response. */
export function queueInstantPreviewBuild(
  projectId: string,
  snapshot: InstantPreviewSnapshotInput
): void {
  if (!isInstantPreviewEnabled(process.env) || !isSnapshotEligibleForInstantPreview(snapshot)) {
    return;
  }
  // Build exactly what the live runner would run.
  const files = upgradeLegacyDbTemplate(snapshot.files);
  runAfterResponse(() =>
    scheduleInstantPreviewBuild({ projectId, treeHash: snapshot.treeHash, files })
  );
}

/**
 * For project hydration: the instant preview URL when the current snapshot's bundle is
 * ready. When it is missing (older projects, or a server restart mid-build) the build is
 * queued so the next reload is fast.
 */
export async function resolveInstantPreviewForHydration(
  projectId: string,
  snapshot: InstantPreviewSnapshotInput | null,
  ctx: OriginDerivationContext
): Promise<InstantPreviewDto | null> {
  if (!snapshot || !isInstantPreviewEnabled(process.env)) return null;
  if (!isSnapshotEligibleForInstantPreview(snapshot)) return null;
  try {
    const { state, previewId } = await getInstantPreviewState(projectId, snapshot.treeHash);
    if (state === "ready") {
      return { url: resolveInstantPreviewUrl(previewId, ctx), treeHash: snapshot.treeHash };
    }
    if (state === "missing") queueInstantPreviewBuild(projectId, snapshot);
  } catch (err) {
    console.warn("[instant-preview] lookup failed:", err instanceof Error ? err.message : err);
  }
  return null;
}
