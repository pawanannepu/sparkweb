import {
  and,
  applyGeneratedProjectName,
  asc,
  db,
  desc,
  designAttachments,
  eq,
  getThreadMemory,
  getUserPreferences,
  isNotNull,
  lt,
  promptMessages,
  saveThreadMemory,
  type ThreadMemoryRecord,
} from "@spark/db";
import { type AiProvider, AUTO_FREE_UTILITY_MODEL, resolveModelProvider } from "@spark/shared";
import { generateText } from "ai";
import { createAiLanguageModel, resolveProviderApiKey } from "@/lib/ai-provider";
import { getArtifactStore } from "@/lib/publishing/deploy-service";
import type { HistoryMessage } from "./context";
import {
  buildMemoryUpdatePrompt,
  type CompletedTurn,
  heuristicMemoryUpdate,
  MEMORY_SYSTEM_PROMPT,
  memoryFromModel,
  parseMemoryResponse,
} from "./memory";
import {
  buildTitleUserPrompt,
  heuristicTitleFromPrompt,
  sanitizeGeneratedTitle,
  TITLE_SYSTEM_PROMPT,
} from "./titles";

const HISTORY_FETCH_LIMIT = 60;
const UTILITY_TIMEOUT_MS = 25_000;

export interface ResolvedModel {
  provider: AiProvider;
  modelId: string;
  apiKey: string;
}

/**
 * Picks the background model for titles and memory: the user's Settings choice when it has
 * a usable key, otherwise OpenRouter's free router when an OpenRouter key exists, otherwise
 * the model driving the chat. Returns null only when nothing is callable.
 */
export async function resolveUtilityModel(params: {
  userId: string;
  fallback?: ResolvedModel | null;
}): Promise<ResolvedModel | null> {
  let preferred: string | null = null;
  try {
    preferred = (await getUserPreferences(db, params.userId)).utilityModel;
  } catch {
    preferred = null;
  }

  if (preferred) {
    const provider = resolveModelProvider(preferred);
    const apiKey = await resolveProviderApiKey({ userId: params.userId, provider });
    if (apiKey) return { provider, modelId: preferred, apiKey };
  }

  const openRouterKey = await resolveProviderApiKey({
    userId: params.userId,
    provider: "openrouter",
  });
  if (openRouterKey) {
    return { provider: "openrouter", modelId: AUTO_FREE_UTILITY_MODEL, apiKey: openRouterKey };
  }

  return params.fallback ?? null;
}

async function runUtilityText(
  model: ResolvedModel,
  params: { system: string; prompt: string; maxOutputTokens: number }
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UTILITY_TIMEOUT_MS);
  try {
    const result = await generateText({
      model: createAiLanguageModel(model.provider, model.modelId, model.apiKey),
      system: params.system,
      prompt: params.prompt,
      maxOutputTokens: params.maxOutputTokens,
      temperature: 0.2,
      abortSignal: controller.signal,
    });
    return result.text?.trim() || null;
  } catch (err) {
    console.warn(
      `[chat] utility model ${model.modelId} failed:`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads the thread's prior messages (oldest first) up to, but excluding, `beforeSeq`,
 * annotated with how many images the user attached to each.
 */
export async function loadThreadHistory(
  threadId: string,
  beforeSeq?: number
): Promise<HistoryMessage[]> {
  const conditions = [eq(promptMessages.threadId, threadId)];
  if (beforeSeq !== undefined) conditions.push(lt(promptMessages.seq, beforeSeq));

  const rows = await db
    .select({
      id: promptMessages.id,
      seq: promptMessages.seq,
      role: promptMessages.role,
      content: promptMessages.content,
      status: promptMessages.status,
      toolCalls: promptMessages.toolCalls,
    })
    .from(promptMessages)
    .where(and(...conditions))
    .orderBy(desc(promptMessages.seq))
    .limit(HISTORY_FETCH_LIMIT);

  const imageCounts = new Map<string, number>();
  try {
    const attachmentRows = await db
      .select({ messageId: designAttachments.messageId })
      .from(designAttachments)
      .where(
        and(
          eq(designAttachments.threadId, threadId),
          eq(designAttachments.kind, "image"),
          isNotNull(designAttachments.messageId)
        )
      );
    for (const row of attachmentRows) {
      if (row.messageId) imageCounts.set(row.messageId, (imageCounts.get(row.messageId) ?? 0) + 1);
    }
  } catch {
    // Attachment counts are a nicety; history still works without them.
  }

  return rows.reverse().map((row) => ({
    seq: row.seq,
    role: row.role,
    content: row.content,
    status: row.status,
    toolCalls: row.toolCalls,
    imageCount: imageCounts.get(row.id) ?? 0,
  }));
}

export interface LoadedImage {
  mediaType: string;
  data: Uint8Array;
  fileName: string;
}

/** Reads stored image attachments for a message, in upload order. */
export async function loadMessageImages(messageId: string): Promise<LoadedImage[]> {
  const rows = await db
    .select({
      storageKey: designAttachments.storageKey,
      mimeType: designAttachments.mimeType,
      fileName: designAttachments.fileName,
    })
    .from(designAttachments)
    .where(and(eq(designAttachments.messageId, messageId), eq(designAttachments.kind, "image")))
    .orderBy(asc(designAttachments.createdAt));

  const store = getArtifactStore();
  const images: LoadedImage[] = [];
  for (const row of rows) {
    if (!row.storageKey) continue;
    const obj = await store.getObject(row.storageKey);
    if (!obj) continue;
    images.push({
      mediaType: row.mimeType || obj.contentType || "image/png",
      data: new Uint8Array(obj.body),
      fileName: row.fileName || "reference",
    });
  }
  return images;
}

/** The latest earlier user message (within the last two user turns) that carried images. */
export async function findRecentImageMessageId(
  threadId: string,
  beforeSeq: number
): Promise<string | null> {
  const rows = await db
    .select({ id: promptMessages.id })
    .from(promptMessages)
    .where(
      and(
        eq(promptMessages.threadId, threadId),
        eq(promptMessages.role, "user"),
        lt(promptMessages.seq, beforeSeq)
      )
    )
    .orderBy(desc(promptMessages.seq))
    .limit(2);

  for (const row of rows) {
    const hasImage = await db
      .select({ id: designAttachments.id })
      .from(designAttachments)
      .where(and(eq(designAttachments.messageId, row.id), eq(designAttachments.kind, "image")))
      .limit(1);
    if (hasImage.length > 0) return row.id;
  }
  return null;
}

/**
 * Names an auto-named project from its first request. Uses the background model when
 * available and falls back to a heuristic title, so a weird prompt-prefix name is always
 * replaced. Returns the applied name, or null when the project was not eligible.
 */
export async function generateAndApplyProjectTitle(params: {
  projectId: string;
  userId: string;
  firstPrompt: string;
  imageCount?: number;
  utilityModel: ResolvedModel | null;
}): Promise<string | null> {
  let title: string | null = null;
  if (params.utilityModel) {
    const raw = await runUtilityText(params.utilityModel, {
      system: TITLE_SYSTEM_PROMPT,
      prompt: buildTitleUserPrompt(params.firstPrompt, params.imageCount),
      maxOutputTokens: 24,
    });
    title = raw ? sanitizeGeneratedTitle(raw) : null;
  }
  title ??= heuristicTitleFromPrompt(params.firstPrompt);

  try {
    return await applyGeneratedProjectName(db, {
      projectId: params.projectId,
      userId: params.userId,
      name: title,
    });
  } catch (err) {
    console.warn("[chat] failed to apply generated title:", err);
    return null;
  }
}

/**
 * Folds a finished turn into the thread's long-term memory. Model-backed when possible,
 * deterministic otherwise; never throws.
 */
export async function updateThreadMemoryAfterTurn(params: {
  threadId: string;
  turn: CompletedTurn;
  utilityModel: ResolvedModel | null;
}): Promise<ThreadMemoryRecord | null> {
  try {
    const previous = await getThreadMemory(db, params.threadId);
    let next: ThreadMemoryRecord | null = null;

    if (params.utilityModel) {
      const raw = await runUtilityText(params.utilityModel, {
        system: MEMORY_SYSTEM_PROMPT,
        prompt: buildMemoryUpdatePrompt(previous, params.turn),
        maxOutputTokens: 900,
      });
      const parsed = raw ? parseMemoryResponse(raw) : null;
      if (parsed) next = memoryFromModel(parsed, params.turn.seq);
    }

    next ??= heuristicMemoryUpdate(previous, params.turn);
    await saveThreadMemory(db, { threadId: params.threadId, memory: next });
    return next;
  } catch (err) {
    console.warn("[chat] memory update failed:", err);
    return null;
  }
}
