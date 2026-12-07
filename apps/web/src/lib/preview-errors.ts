import type { PreviewErrorPayload } from "@spark/shared";

/**
 * Errors caused by the sandbox environment rather than the app's code. Sending these to
 * the AI repair loop only burns attempts; the fix is reloading the workspace document
 * (e.g. so COOP/COEP cross-origin isolation applies after a client-side navigation).
 */
export function isEnvironmentPreviewError(error: Pick<PreviewErrorPayload, "message">): boolean {
  const message = error.message.toLowerCase();
  return (
    message.includes("crossoriginisolated") ||
    message.includes("sharedarraybuffer") ||
    message.includes("cross-origin isolation") ||
    message.includes("unable to create more instances")
  );
}
