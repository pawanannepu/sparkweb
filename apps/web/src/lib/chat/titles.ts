export const TITLE_SYSTEM_PROMPT = `You name projects in an AI app builder. Given the user's first request, reply with a short, specific title for the app they want.

Rules:
- 2 to 5 words, Title Case, at most 40 characters.
- Name the product, not the request: "Weather Dashboard", not "Build A Weather App".
- Keep meaningful specifics (domain, audience, signature feature): "Clinic Appointment Booker", "Habit Streak Tracker".
- No quotes, emojis, trailing punctuation, or words like "App Request", "Project", "Untitled".
- Reply with the title only.`;

export function buildTitleUserPrompt(firstPrompt: string, imageCount = 0): string {
  const text = firstPrompt.replace(/\s+/g, " ").trim().slice(0, 1_200);
  const imageNote =
    imageCount > 0 ? `\n(The user also attached ${imageCount} design reference image(s).)` : "";
  return `User request: ${text || "(no text)"}${imageNote}\n\nTitle:`;
}

const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

function toTitleCase(words: string[]): string {
  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && SMALL_WORDS.has(lower)) return lower;
      // Keep acronyms and mixed-case brand names (CRM, SaaS, iPhone) as typed.
      if (/[A-Z]/.test(word.slice(1)) || (word.length <= 4 && word === word.toUpperCase())) {
        return word;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

/** Cleans a model reply into a usable title, or returns null when it is unusable. */
export function sanitizeGeneratedTitle(raw: string): string | null {
  let title = raw
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!title) return null;
  title = title
    .replace(/^(?:title|project name|name)\s*[:\-–]\s*/i, "")
    .replace(/^["'`*#\s]+|["'`*.!?:;,\s]+$/g, "")
    .replace(/[\p{Extended_Pictographic}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (title.length < 2) return null;
  if (/^(untitled|new project|app|project)$/i.test(title)) return null;
  const words = title.split(" ").slice(0, 6);
  let result = words.join(" ");
  if (result.length > 48) result = `${result.slice(0, 47).trimEnd()}…`;
  return result;
}

const LEADING_FILLER =
  /^(?:(?:please|pls|hey|hi|can you|could you|would you|i want(?: you)? to|i need|i'd like(?: you)? to|help me|let's|lets)\s+)*(?:(?:build|create|make|generate|design|develop|code|write|implement|set up|setup|spin up)\s+)?(?:me\s+)?(?:(?:a|an|the|my|some|simple|basic|small|quick|full|complete|modern|beautiful|nice|clean)\s+)*/i;

const TRAILING_CLAUSE =
  /\s+(?:that|which|where|with|using|in|for|so that|to let|to allow|where each|consisting|having|including|built with|backed by)\b.*$/i;

/**
 * Deterministic title from the first prompt, used when no background model is available
 * or the model's reply is unusable. "build a weather app with hourly charts" → "Weather App".
 */
export function heuristicTitleFromPrompt(prompt: string): string {
  const firstSentence =
    prompt
      .replace(/\s+/g, " ")
      .trim()
      .split(/[.!?\n]/)[0] ?? "";
  let core = firstSentence.replace(LEADING_FILLER, "").replace(TRAILING_CLAUSE, "").trim();
  core = core
    .replace(/[^\p{L}\p{N}\s&'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  let words = core.split(" ").filter(Boolean);
  if (words.length === 0) return "New App";
  if (words.length > 5) words = words.slice(0, 5);
  const titled = toTitleCase(words);
  return titled.length > 40 ? `${titled.slice(0, 39).trimEnd()}…` : titled;
}
