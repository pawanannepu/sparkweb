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

const DEV_INSTANT_PREVIEW_SECRET = "sparkweb-instant-preview-dev-only";

function configuredInstantPreviewSecret(env: Record<string, string | undefined>): string | null {
  return env.SPARK_ENCRYPTION_KEY?.trim() || env.AUTH_SECRET?.trim() || null;
}

/**
 * The preview id is the only thing keeping a preview URL private, so production never
 * falls back to a public constant: without a secret, instant preview is disabled instead.
 */
export function resolveInstantPreviewSecret(env: Record<string, string | undefined>): string {
  const configured = configuredInstantPreviewSecret(env);
  if (configured) return configured;
  if (env.NODE_ENV === "production") {
    throw new Error("SPARK_ENCRYPTION_KEY or AUTH_SECRET must be set for instant preview.");
  }
  return DEV_INSTANT_PREVIEW_SECRET;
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
  if (env.INSTANT_PREVIEW === "false" || env.NODE_ENV === "test") return false;
  return env.NODE_ENV !== "production" || configuredInstantPreviewSecret(env) !== null;
}
