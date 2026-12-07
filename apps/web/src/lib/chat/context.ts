/**
 * Context engineering for Spark chat turns.
 *
 * A generation request is assembled from three memory tiers, each with its own budget:
 *  - Long-term memory: a rolling summary plus durable project facts (see memory.ts),
 *    so decisions from early turns survive after they leave the window.
 *  - Short-term memory: the most recent turns verbatim, sent as real alternating
 *    user/assistant messages and bounded by a token budget (sliding window).
 *  - Working memory: the current workspace files, which are the source of truth for code.
 *    Files are included whole or not at all (never silently cut mid-file) and ranked by
 *    relevance to the request, with a manifest listing every file in the project.
 *
 * Everything here is pure so it can be unit tested without a database or model.
 */

import type { ThreadMemoryRecord } from "@spark/db";
import { formatElementLocation, type PromptElementReference } from "@spark/shared";

export type ChatRole = "user" | "assistant";

export interface HistoryMessage {
  seq: number;
  role: "user" | "assistant" | "system";
  content: string;
  status: "pending" | "streaming" | "completed" | "failed";
  toolCalls?: unknown;
  /** Number of images the user attached to this message. */
  imageCount?: number;
}

export interface ConversationTurn {
  role: ChatRole;
  content: string;
}

export interface ContextBudget {
  /** Token budget for the verbatim short-term window. */
  historyTokens: number;
  /** Maximum messages in the short-term window. */
  historyMessages: number;
  /** Character budget for workspace file contents. */
  fileChars: number;
}

const DEFAULT_CONTEXT_TOKENS = 64_000;
const CHARS_PER_TOKEN = 4;

const NON_CONTEXT_PATHS = new Set([
  "plugins/spark-inspector.js",
  "src/spark-inspector-client.ts",
  "src/spark-db-bridge.ts",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
]);

const CORE_PATHS = new Map<string, number>([
  ["src/App.tsx", 320],
  ["src/index.css", 300],
  ["tailwind.config.js", 300],
  ["package.json", 280],
  ["src/main.tsx", 260],
  ["src/lib/db.ts", 220],
  ["index.html", 200],
  ["vite.config.ts", 60],
]);

const MAX_ASSISTANT_TURN_CHARS = 2_400;

/** Rough token estimate (≈4 characters per token across common tokenizers). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Splits a model's context window between history and files, leaving the rest for the
 * system prompt, memory, the request, and the (often large) file output.
 */
export function computeContextBudget(contextLength?: number): ContextBudget {
  const windowTokens = contextLength && contextLength > 0 ? contextLength : DEFAULT_CONTEXT_TOKENS;
  return {
    historyTokens: Math.round(clamp(windowTokens * 0.08, 2_000, 10_000)),
    historyMessages: 16,
    fileChars: Math.round(clamp(windowTokens * CHARS_PER_TOKEN * 0.42, 40_000, 260_000)),
  };
}

function truncateMiddle(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * 0.7);
  const tail = maxChars - head;
  return `${text.slice(0, head)}\n…[truncated]…\n${text.slice(-tail)}`;
}

function readTurnFiles(toolCalls: unknown): string[] {
  if (!toolCalls || typeof toolCalls !== "object") return [];
  const ops = (toolCalls as { fileOperations?: unknown }).fileOperations;
  if (!Array.isArray(ops)) return [];
  const paths = ops
    .map((op) => (op && typeof op === "object" ? (op as { path?: unknown }).path : undefined))
    .filter((p): p is string => typeof p === "string");
  return Array.from(new Set(paths));
}

function readVerification(toolCalls: unknown): string | null {
  if (!toolCalls || typeof toolCalls !== "object") return null;
  const status = (toolCalls as { verificationStatus?: unknown }).verificationStatus;
  return typeof status === "string" ? status : null;
}

function readError(toolCalls: unknown): string | null {
  if (!toolCalls || typeof toolCalls !== "object") return null;
  const err = (toolCalls as { error?: unknown }).error;
  return typeof err === "string" ? err : null;
}

/** Paths written by the most recent assistant turns (most recent first). */
export function collectRecentlyTouchedFiles(
  history: readonly HistoryMessage[],
  turns = 3
): string[] {
  const touched: string[] = [];
  let seen = 0;
  for (let i = history.length - 1; i >= 0 && seen < turns; i--) {
    const msg = history[i];
    if (msg?.role !== "assistant") continue;
    const files = readTurnFiles(msg.toolCalls);
    if (files.length === 0) continue;
    seen++;
    for (const f of files) if (!touched.includes(f)) touched.push(f);
  }
  return touched;
}

/** Renders a stored assistant message as the compact record the model sees in history. */
export function formatAssistantTurn(msg: HistoryMessage): string {
  if (msg.status === "failed") {
    const err = readError(msg.toolCalls);
    return `(This request failed and no changes were applied${err ? `: ${truncateMiddle(err, 240)}` : ""}.)`;
  }

  const parts: string[] = [];
  const body = msg.content.trim();
  if (body) parts.push(truncateMiddle(body, MAX_ASSISTANT_TURN_CHARS));

  const files = readTurnFiles(msg.toolCalls);
  if (files.length > 0) {
    const listed = files.slice(0, 20).join(", ");
    parts.push(
      `Files changed: ${listed}${files.length > 20 ? ` (+${files.length - 20} more)` : ""}`
    );
  }

  const verification = readVerification(msg.toolCalls);
  if (verification === "exhausted") {
    parts.push("(The preview still showed errors after this change.)");
  } else if (verification === "healed") {
    parts.push("(Build errors were auto-repaired after this change.)");
  }

  return parts.join("\n") || "(Applied code changes.)";
}

function formatUserTurn(msg: HistoryMessage): string {
  // User turns are kept verbatim; the history token budget decides which turns fit.
  const text = msg.content.trim();
  const imageNote =
    msg.imageCount && msg.imageCount > 0
      ? `[Attached ${msg.imageCount} reference image${msg.imageCount === 1 ? "" : "s"}]`
      : "";
  return [imageNote, text].filter(Boolean).join("\n") || "(empty message)";
}

const NO_REPLY_PLACEHOLDER = "(No changes were applied for this request.)";

/**
 * Builds the verbatim short-term window: the newest turns that fit the token budget,
 * normalized to strictly alternate user → assistant and to start with a user turn
 * (required by several providers). The current request is not part of `history`.
 */
export function buildShortTermWindow(
  history: readonly HistoryMessage[],
  budget: Pick<ContextBudget, "historyTokens" | "historyMessages">
): ConversationTurn[] {
  const rendered: ConversationTurn[] = history
    .filter((m) => m.role === "user" || m.role === "assistant")
    .filter((m) => m.role === "user" || m.status !== "pending")
    .map((m) => ({
      role: m.role as ChatRole,
      content: m.role === "user" ? formatUserTurn(m) : formatAssistantTurn(m),
    }));

  // Walk backwards, keeping whole messages until either budget runs out.
  const kept: ConversationTurn[] = [];
  let tokens = 0;
  for (let i = rendered.length - 1; i >= 0; i--) {
    const turn = rendered[i];
    if (!turn) continue;
    const cost = estimateTokens(turn.content);
    if (kept.length >= budget.historyMessages) break;
    if (kept.length > 0 && tokens + cost > budget.historyTokens) break;
    kept.unshift(turn);
    tokens += cost;
  }

  // Normalize alternation.
  const normalized: ConversationTurn[] = [];
  for (const turn of kept) {
    const prev = normalized[normalized.length - 1];
    if (!prev) {
      if (turn.role === "assistant") continue; // must start with the user
      normalized.push(turn);
      continue;
    }
    if (prev.role === turn.role) {
      if (turn.role === "user") {
        normalized.push({ role: "assistant", content: NO_REPLY_PLACEHOLDER });
        normalized.push(turn);
      } else {
        normalized[normalized.length - 1] = {
          role: "assistant",
          content: `${prev.content}\n\n${turn.content}`,
        };
      }
      continue;
    }
    normalized.push(turn);
  }

  // The next message is the new user request, so history must end on an assistant turn.
  const last = normalized[normalized.length - 1];
  if (last?.role === "user") {
    normalized.push({ role: "assistant", content: NO_REPLY_PLACEHOLDER });
  }
  return normalized;
}

export interface WorkspaceFileSelection {
  included: Array<{ path: string; content: string; truncated: boolean }>;
  omitted: string[];
  manifest: string;
  totalFiles: number;
}

/** File basename without extension, case preserved (so camelCase can still be split). */
function basenameWithoutExt(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

function splitWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );
}

function scoreFile(path: string, promptLower: string, promptWords: Set<string>, touched: string[]) {
  let score = 0;
  if (promptLower.includes(path.toLowerCase())) score += 1_000;
  const rawBase = basenameWithoutExt(path);
  const base = rawBase.toLowerCase();
  if (base.length >= 4 && (promptWords.has(base) || promptLower.includes(base))) score += 600;
  // Component names like TodoList.tsx also match "todo list" in plain prose.
  const baseWords = rawBase
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (baseWords.length > 1 && baseWords.every((w) => w.length < 3 || promptWords.has(w))) {
    score += 400;
  }
  const touchedIdx = touched.indexOf(path);
  if (touchedIdx >= 0) score += 500 - touchedIdx * 20;
  score += CORE_PATHS.get(path) ?? 0;
  if (path.startsWith("src/components/") || path.startsWith("src/pages/")) score += 120;
  else if (path.startsWith("src/lib/") || path.startsWith("src/hooks/")) score += 100;
  else if (path.startsWith("src/")) score += 90;
  return score;
}

function isContextCandidate(path: string): boolean {
  if (NON_CONTEXT_PATHS.has(path)) return false;
  if (path.startsWith("node_modules/") || path.startsWith("dist/")) return false;
  return /\.(tsx?|jsx?|css|json|html|md|sql|svg)$/i.test(path);
}

/**
 * Chooses which workspace files to show the model in full. Higher-relevance files are
 * included first; a file is either shown whole or listed in the manifest as not shown,
 * so the model never rewrites a file from a truncated view of it.
 */
export function selectWorkspaceFiles(
  files: Readonly<Record<string, string>>,
  opts: { prompt: string; recentlyTouched?: readonly string[]; budgetChars: number }
): WorkspaceFileSelection {
  const candidates = Object.keys(files).filter(isContextCandidate);
  const promptLower = opts.prompt.toLowerCase();
  const promptWords = splitWords(opts.prompt);
  const touched = [...(opts.recentlyTouched ?? [])];

  const ranked = candidates
    .map((path) => ({ path, score: scoreFile(path, promptLower, promptWords, touched) }))
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));

  const included: WorkspaceFileSelection["included"] = [];
  const omitted: string[] = [];
  let remaining = opts.budgetChars;

  for (const { path, score } of ranked) {
    const content = files[path] ?? "";
    // seed.sql can be huge and is regenerated from the database viewer; list it only.
    if (path === "seed.sql" && content.length > 4_000) {
      omitted.push(path);
      continue;
    }
    if (content.length <= remaining) {
      included.push({ path, content, truncated: false });
      remaining -= content.length;
    } else if (score >= 500 && remaining > 6_000 && included.length === 0) {
      // A single oversized but essential file: show its head and tail, clearly marked.
      included.push({ path, content: truncateMiddle(content, remaining - 200), truncated: true });
      remaining = 0;
    } else {
      omitted.push(path);
    }
  }

  const includedSet = new Set(included.map((f) => f.path));
  const manifestLines = Object.keys(files)
    .filter((p) => !NON_CONTEXT_PATHS.has(p))
    .sort()
    .map((p) => {
      const lines = (files[p] ?? "").split("\n").length;
      const marker = includedSet.has(p)
        ? included.find((f) => f.path === p)?.truncated
          ? "partial"
          : "shown"
        : "not shown";
      return `- ${p} (${lines} lines, ${marker})`;
    });

  return {
    included,
    omitted,
    manifest: manifestLines.join("\n"),
    totalFiles: Object.keys(files).length,
  };
}

/** Renders the workspace section of the final user message. */
export function formatWorkspaceContext(selection: WorkspaceFileSelection): string {
  if (selection.totalFiles === 0) {
    return [
      '<workspace status="empty">',
      "This is a brand-new project with no files yet. Create every file the app needs to run:",
      "package.json, index.html, src/main.tsx, src/index.css, src/App.tsx, plus focused modules",
      "under src/components/ and src/lib/ (and src/lib/db.ts when data must persist).",
      "</workspace>",
    ].join("\n");
  }

  const blocks = selection.included.map(
    (f) => `<file path="${f.path}"${f.truncated ? ' truncated="true"' : ""}>\n${f.content}\n</file>`
  );
  const omittedNote =
    selection.omitted.length > 0
      ? `\nFiles marked "not shown" exist and keep working as they are. Do not recreate or overwrite them unless the request truly requires it; if you must change one, write it in full and keep its existing exports.`
      : "";

  return [
    `<workspace files="${selection.totalFiles}">`,
    "<manifest>",
    selection.manifest,
    "</manifest>",
    ...blocks,
    "</workspace>",
    omittedNote,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Renders long-term memory for the system prompt. Returns an empty string when there is none. */
export function formatProjectMemory(memory: ThreadMemoryRecord | null | undefined): string {
  if (!memory) return "";
  const facts = memory.facts.filter((f) => f.trim().length > 0);
  const summary = memory.summary.trim();
  if (!summary && facts.length === 0) return "";
  const sections = ["# Project memory (long-term)"];
  sections.push(
    "Durable knowledge about this project from earlier in the conversation. Treat these as standing decisions unless the user changes them; the workspace files remain the source of truth for code."
  );
  if (facts.length > 0) {
    sections.push(`## Decisions and preferences\n${facts.map((f) => `- ${f}`).join("\n")}`);
  }
  if (summary) sections.push(`## Conversation so far\n${summary}`);
  return sections.join("\n\n");
}

export interface FinalRequestParams {
  prompt: string;
  workspace: string;
  confirmedOutlineContext?: string | null;
  imageCount: number;
  priorImageCount?: number;
  isEditingExistingApp: boolean;
  /** Elements the user picked in the preview with the inspector. */
  selectedElements?: readonly PromptElementReference[];
}

/**
 * Describes the elements the user clicked in the preview so the model edits exactly those.
 * Each carries its source location (when the inspector could tag it) and an HTML excerpt.
 */
export function formatSelectedElementsContext(
  elements: readonly PromptElementReference[]
): string | null {
  if (elements.length === 0) return null;
  const items = elements.map((element, index) => {
    const location = formatElementLocation(element);
    const lines = [
      `${index + 1}. <${element.tagName}>${location ? ` at ${location}` : " (source location unknown)"}`,
    ];
    if (element.textContent) lines.push(`   text: "${element.textContent}"`);
    if (element.classes.length > 0) lines.push(`   classes: ${element.classes.join(" ")}`);
    if (element.html) lines.push(`   html: ${element.html}`);
    return lines.join("\n");
  });
  return [
    `<selected_elements count="${elements.length}">`,
    "The user selected these elements in the live preview. The request below is about them: change these elements (and only what they need around them). Use the file and line to find each one; the line points at its opening JSX tag. If the element is rendered by a reusable component or a list, change the component or the data that produces it.",
    ...items,
    "</selected_elements>",
  ].join("\n");
}

/** Text of the final user message: workspace first, then references, then the request last. */
export function buildFinalRequestText(params: FinalRequestParams): string {
  const parts: string[] = [params.workspace];

  if (params.confirmedOutlineContext?.trim()) {
    parts.push(params.confirmedOutlineContext.trim());
  }

  if (params.priorImageCount && params.priorImageCount > 0) {
    parts.push(
      `<reference_images source="earlier turn">The first ${params.priorImageCount} image(s) below were attached by the user in an earlier message and are still relevant context.</reference_images>`
    );
  }

  if (params.imageCount > 0) {
    parts.push(
      `<reference_images count="${params.imageCount}">The user attached ${params.imageCount} image(s) with this request (the last ${params.imageCount} image(s) below). Study them closely: match layout, structure, spacing, colors, typography, and copy where legible. If the request text is brief, treat the images as the specification.</reference_images>`
    );
  }

  const selectedElementsContext = formatSelectedElementsContext(params.selectedElements ?? []);
  if (selectedElementsContext) parts.push(selectedElementsContext);

  parts.push(`<request>\n${params.prompt.trim()}\n</request>`);

  parts.push(
    params.isEditingExistingApp
      ? "This is a follow-up on the existing app above. Apply the request on top of the current code: change only what the request needs, keep every other feature, file, and behavior working, and return each file you modify in full."
      : "Build the complete app for this request from scratch."
  );

  return parts.join("\n\n");
}
