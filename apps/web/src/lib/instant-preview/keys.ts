import { createHmac } from "node:crypto";

/**
 * Instant previews are static production builds of a saved snapshot, served from an
 * isolated `spv-<id>.<host>` origin. The id is an HMAC of (project, tree hash), so it is
 * stable for identical code, unguessable without the server secret, and short enough
 * for a DNS label (63 chars max).
 */

export const INSTANT_PREVIEW_PREFIX = "spv-";
export const INSTANT_PREVIEW_ID_LENGTH = 40;
const STORAGE_ROOT = "instant-previews";
/** Internal marker file; never served to the iframe. */
export const INSTANT_PREVIEW_STATUS_FILE = "__spark_status.json";

const ID_PATTERN = new RegExp(`^[a-f0-9]{${INSTANT_PREVIEW_ID_LENGTH}}$`);

export function resolveInstantPreviewSecret(env: Record<string, string | undefined>): string {
  return env.SPARK_ENCRYPTION_KEY || env.AUTH_SECRET || "sparkweb-instant-preview";
}

export function computeInstantPreviewId(
  projectId: string,
  treeHash: string,
  secret: string
): string {
  return createHmac("sha256", secret)
    .update(`instant-preview:v1:${projectId}:${treeHash}`)
    .digest("hex")
    .slice(0, INSTANT_PREVIEW_ID_LENGTH);
}

export function isValidInstantPreviewId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export function instantPreviewStoragePrefix(previewId: string): string {
  if (!isValidInstantPreviewId(previewId)) throw new Error("Invalid instant preview id");
  return `${STORAGE_ROOT}/${previewId}`;
}

export function isInstantPreviewEnabled(env: Record<string, string | undefined>): boolean {
  return env.INSTANT_PREVIEW !== "false" && env.NODE_ENV !== "test";
}
