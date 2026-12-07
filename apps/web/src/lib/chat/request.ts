import type { ThreadMemoryRecord } from "@spark/db";
import type { PromptElementReference } from "@spark/shared";
import type { ModelMessage } from "ai";
import {
  buildFinalRequestText,
  buildShortTermWindow,
  type ContextBudget,
  collectRecentlyTouchedFiles,
  formatProjectMemory,
  formatWorkspaceContext,
  type HistoryMessage,
  selectWorkspaceFiles,
} from "./context";

export interface RequestImage {
  mediaType: string;
  data: Uint8Array;
}

export interface BuildGenerationRequestParams {
  systemPrompt: string;
  prompt: string;
  history: readonly HistoryMessage[];
  memory: ThreadMemoryRecord | null;
  files: Readonly<Record<string, string>>;
  budget: ContextBudget;
  confirmedOutlineContext?: string | null;
  images?: readonly RequestImage[];
  /** Images from an earlier turn that should stay visible (sent before the new ones). */
  priorImages?: readonly RequestImage[];
  /** Elements the user picked in the preview with the inspector. */
  selectedElements?: readonly PromptElementReference[];
}

export interface GenerationRequest {
  system: string;
  messages: ModelMessage[];
  /** Diagnostics for logs and tests. */
  stats: {
    historyTurns: number;
    filesShown: number;
    filesOmitted: number;
    hasMemory: boolean;
    imageCount: number;
  };
}

/**
 * Assembles the full model request for a generation turn:
 * system prompt + long-term memory, the short-term window as real chat turns,
 * then one final user message with the workspace, references, and the request.
 */
export function buildGenerationRequest(params: BuildGenerationRequestParams): GenerationRequest {
  const memoryBlock = formatProjectMemory(params.memory);
  const system = memoryBlock ? `${params.systemPrompt}\n\n${memoryBlock}` : params.systemPrompt;

  const window = buildShortTermWindow(params.history, params.budget);

  const selection = selectWorkspaceFiles(params.files, {
    prompt: params.prompt,
    recentlyTouched: collectRecentlyTouchedFiles(params.history),
    budgetChars: params.budget.fileChars,
  });

  const images = params.images ?? [];
  const priorImages = params.priorImages ?? [];

  const text = buildFinalRequestText({
    prompt: params.prompt,
    workspace: formatWorkspaceContext(selection),
    confirmedOutlineContext: params.confirmedOutlineContext,
    imageCount: images.length,
    priorImageCount: priorImages.length,
    isEditingExistingApp: selection.totalFiles > 0,
    selectedElements: params.selectedElements,
  });

  const finalMessage: ModelMessage =
    images.length + priorImages.length > 0
      ? {
          role: "user",
          content: [
            { type: "text", text },
            ...[...priorImages, ...images].map((img) => ({
              type: "file" as const,
              mediaType: img.mediaType,
              data: img.data,
            })),
          ],
        }
      : { role: "user", content: text };

  const messages: ModelMessage[] = [
    ...window.map(
      (turn): ModelMessage =>
        turn.role === "user"
          ? { role: "user", content: turn.content }
          : { role: "assistant", content: turn.content }
    ),
    finalMessage,
  ];

  return {
    system,
    messages,
    stats: {
      historyTurns: window.length,
      filesShown: selection.included.length,
      filesOmitted: selection.omitted.length,
      hasMemory: Boolean(memoryBlock),
      imageCount: images.length + priorImages.length,
    },
  };
}
