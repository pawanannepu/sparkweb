import type { ThreadMemoryRecord } from "@spark/db";

/** Inputs describing one finished turn, used to fold it into long-term memory. */
export interface CompletedTurn {
  seq: number;
  userPrompt: string;
  assistantSummary: string;
  filesChanged: readonly string[];
  imageCount?: number;
}

export const MAX_MEMORY_FACTS = 24;
export const MAX_MEMORY_SUMMARY_CHARS = 3_200;
const MAX_FACT_CHARS = 220;

export const MEMORY_SYSTEM_PROMPT = `You maintain the long-term memory of an AI app-building assistant. After each turn you receive the previous memory and the latest exchange, and you return the updated memory.

Memory has two parts:
1. "facts": durable decisions and preferences that future turns must respect. Examples: the app's purpose and name, color palette and theme ("primary colors are red and blue"), fonts and visual style, pages and features that exist, data model and table names, libraries chosen, and explicit user preferences or constraints ("keep the sidebar collapsed by default", "no dark mode").
2. "summary": a concise, chronological narrative of what has been built and changed so far, written so someone with no other context understands the project's evolution.

Rules:
- Update, do not just append. When a new decision replaces an old one (e.g. colors changed from green to red and blue), rewrite or remove the outdated fact.
- Each fact is one short, specific, self-contained sentence. At most ${MAX_MEMORY_FACTS} facts; merge or drop the least important when over.
- Keep the summary under 250 words. Compress older history more than recent history.
- Record only what actually happened or was decided. Never invent details, file contents, or intentions.
- Ignore transient errors and repair chatter unless they changed a decision.
- Respond with only a JSON object: {"facts": string[], "summary": string}`;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** User prompt for the memory-compression call. */
export function buildMemoryUpdatePrompt(
  previous: ThreadMemoryRecord | null,
  turn: CompletedTurn
): string {
  const prev = previous
    ? JSON.stringify({ facts: previous.facts, summary: previous.summary })
    : '{"facts": [], "summary": ""}';
  const files = turn.filesChanged.length > 0 ? turn.filesChanged.join(", ") : "none";
  return [
    `<previous_memory>\n${prev}\n</previous_memory>`,
    "<latest_turn>",
    `User request: ${clip(turn.userPrompt, 2_000)}`,
    turn.imageCount ? `User attached ${turn.imageCount} reference image(s).` : "",
    `Assistant reply: ${clip(turn.assistantSummary, 1_500)}`,
    `Files changed: ${files}`,
    "</latest_turn>",
    "Return the updated memory JSON.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parses the model's memory JSON, tolerating code fences and surrounding prose. */
export function parseMemoryResponse(raw: string): { facts: string[]; summary: string } | null {
  const text = raw.trim();
  const candidates = [text];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) candidates.push(fence[1].trim());
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last > first) candidates.push(text.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { facts?: unknown; summary?: unknown };
      if (!parsed || typeof parsed !== "object") continue;
      const facts = Array.isArray(parsed.facts)
        ? parsed.facts
            .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
            .map((f) => clip(f, MAX_FACT_CHARS))
        : null;
      const summary = typeof parsed.summary === "string" ? parsed.summary.trim() : null;
      if (facts === null || summary === null) continue;
      return {
        facts: Array.from(new Set(facts)).slice(0, MAX_MEMORY_FACTS),
        summary: clip(summary, MAX_MEMORY_SUMMARY_CHARS),
      };
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function memoryFromModel(
  parsed: { facts: string[]; summary: string },
  seq: number,
  now: Date = new Date()
): ThreadMemoryRecord {
  return {
    facts: parsed.facts,
    summary: parsed.summary,
    summarizedThroughSeq: seq,
    updatedAt: now.toISOString(),
    source: "model",
  };
}

/**
 * Deterministic fallback when no background model is available: appends a one-line digest
 * of the turn to the summary (dropping the oldest lines past the cap) and keeps the first
 * request as an anchoring fact.
 */
export function heuristicMemoryUpdate(
  previous: ThreadMemoryRecord | null,
  turn: CompletedTurn,
  now: Date = new Date()
): ThreadMemoryRecord {
  const priorLines = previous?.summary ? previous.summary.split("\n").filter(Boolean) : [];
  const filesNote =
    turn.filesChanged.length > 0
      ? ` [${turn.filesChanged.slice(0, 6).join(", ")}${turn.filesChanged.length > 6 ? ", …" : ""}]`
      : "";
  const line = `- User asked: "${clip(turn.userPrompt, 180)}" → ${clip(turn.assistantSummary || "changes applied", 220)}${filesNote}`;
  const lines = [...priorLines, line];
  while (lines.join("\n").length > MAX_MEMORY_SUMMARY_CHARS && lines.length > 1) {
    lines.shift();
  }

  const facts = [...(previous?.facts ?? [])];
  if (facts.length === 0 && turn.userPrompt.trim()) {
    facts.push(`Original goal: ${clip(turn.userPrompt, MAX_FACT_CHARS - 16)}`);
  }

  return {
    facts: facts.slice(0, MAX_MEMORY_FACTS),
    summary: lines.join("\n"),
    summarizedThroughSeq: turn.seq,
    updatedAt: now.toISOString(),
    source: "heuristic",
  };
}
