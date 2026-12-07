import { z } from "zod";

/** Background model used for chat titles and memory compression. */
export interface UserPreferencesDto {
  /** null = automatic: a free OpenRouter model when an OpenRouter key exists, else the chat model. */
  utilityModel: string | null;
}

export const UpdateUserPreferencesBodySchema = z.object({
  utilityModel: z.string().trim().max(200).nullable(),
});

export type UpdateUserPreferencesBody = z.infer<typeof UpdateUserPreferencesBodySchema>;

/** Free OpenRouter router model used when the utility model is left on automatic. */
export const AUTO_FREE_UTILITY_MODEL = "openrouter/free";

/** Verification outcome recorded on an assistant turn once the preview is checked. */
export type TurnVerificationStatus = "clean" | "healed" | "exhausted";

/** Display metadata the chat renders under an assistant turn (live or hydrated from the DB). */
export interface ChatTurnMeta {
  files?: string[];
  verification?: TurnVerificationStatus;
  snapshotId?: string | null;
  model?: string;
  repairs?: number;
}

/**
 * Pulls display metadata out of a persisted assistant message's `tool_calls` JSON,
 * tolerating legacy and partial shapes.
 */
export function extractChatTurnMeta(toolCalls: unknown, snapshotId?: string | null): ChatTurnMeta {
  if (!toolCalls || typeof toolCalls !== "object") {
    return snapshotId ? { snapshotId } : {};
  }
  const record = toolCalls as Record<string, unknown>;
  const ops = Array.isArray(record.fileOperations) ? record.fileOperations : [];
  const files = ops
    .map((op) => (op && typeof op === "object" ? (op as Record<string, unknown>).path : undefined))
    .filter((p): p is string => typeof p === "string");
  const verification =
    record.verificationStatus === "clean" ||
    record.verificationStatus === "healed" ||
    record.verificationStatus === "exhausted"
      ? record.verificationStatus
      : undefined;
  const healing = record.healing as { totalRepairs?: unknown } | undefined;
  const repairs = typeof healing?.totalRepairs === "number" ? healing.totalRepairs : undefined;
  return {
    ...(files.length > 0 ? { files: Array.from(new Set(files)) } : {}),
    ...(verification ? { verification } : {}),
    ...(snapshotId ? { snapshotId } : {}),
    ...(typeof record.model === "string" ? { model: record.model } : {}),
    ...(repairs ? { repairs } : {}),
  };
}
