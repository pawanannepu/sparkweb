import { z } from "zod";

/** Most elements a single prompt can point at; keeps the request focused and small. */
export const MAX_PROMPT_ELEMENTS = 5;

const MAX_TEXT_LENGTH = 300;
const MAX_HTML_LENGTH = 800;

/** A preview element the user clicked in inspect mode and attached to a prompt. */
export const PromptElementReferenceSchema = z.object({
  selector: z.string().min(1).max(500),
  tagName: z.string().min(1).max(64),
  file: z.string().max(300).optional(),
  line: z.number().int().positive().optional(),
  textContent: z.string().max(MAX_TEXT_LENGTH),
  html: z.string().max(MAX_HTML_LENGTH).optional(),
  classes: z.array(z.string().max(200)).max(60),
});

export type PromptElementReference = z.infer<typeof PromptElementReferenceSchema>;

export const PromptElementReferencesSchema = z
  .array(PromptElementReferenceSchema)
  .max(MAX_PROMPT_ELEMENTS);

/** Shape of a selection as the preview's inspector reports it. */
export interface InspectedElementLike {
  selector: string;
  tagName: string;
  source?: { file: string; line: number };
  classes: readonly string[];
  textContent: string;
  html?: string;
}

const collapse = (value: string): string => value.replace(/\s+/g, " ").trim();

const truncate = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

export function toPromptElementReference(element: InspectedElementLike): PromptElementReference {
  const file = element.source?.file?.trim();
  const line = element.source?.line;
  return {
    selector: truncate(element.selector, 500),
    tagName: truncate(element.tagName.toLowerCase(), 64),
    ...(file ? { file: truncate(file, 300) } : {}),
    ...(file && typeof line === "number" && Number.isInteger(line) && line > 0 ? { line } : {}),
    textContent: truncate(collapse(element.textContent), MAX_TEXT_LENGTH),
    ...(element.html ? { html: truncate(collapse(element.html), MAX_HTML_LENGTH) } : {}),
    classes: element.classes.slice(0, 60).map((cls) => truncate(cls, 200)),
  };
}

/** Same element when both point at the same source location (or, untagged, the same selector). */
export function isSameElementReference(
  a: PromptElementReference,
  b: PromptElementReference
): boolean {
  if (a.file && b.file) return a.file === b.file && a.line === b.line && a.selector === b.selector;
  return a.selector === b.selector && a.textContent === b.textContent;
}

/**
 * Adds the element, or removes it when it is already attached (clicking twice deselects).
 * When the list is full the oldest element makes room.
 */
export function toggleElementReference(
  list: readonly PromptElementReference[],
  element: PromptElementReference
): PromptElementReference[] {
  if (list.some((item) => isSameElementReference(item, element))) {
    return list.filter((item) => !isSameElementReference(item, element));
  }
  const next = [...list, element];
  return next.length > MAX_PROMPT_ELEMENTS ? next.slice(next.length - MAX_PROMPT_ELEMENTS) : next;
}

/** Short chip label, e.g. `button "Get started"` or `section`. */
export function describeElementReference(element: PromptElementReference): string {
  const text = collapse(element.textContent);
  return text ? `${element.tagName} "${truncate(text, 28)}"` : element.tagName;
}

/** Where the element lives in the code, e.g. `src/App.tsx:42`. */
export function formatElementLocation(element: PromptElementReference): string | null {
  if (!element.file) return null;
  return element.line ? `${element.file}:${element.line}` : element.file;
}

/** Reads the elements stored with a user message (`toolCalls.selectedElements`). */
export function readElementReferences(toolCalls: unknown): PromptElementReference[] {
  if (!toolCalls || typeof toolCalls !== "object") return [];
  const parsed = PromptElementReferencesSchema.safeParse(
    (toolCalls as { selectedElements?: unknown }).selectedElements
  );
  return parsed.success ? parsed.data : [];
}
