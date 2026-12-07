import type { ProjectFile } from "@spark/shared";

export interface BuildRepairUserPromptParams {
  category?: string;
  message: string;
  line?: number;
  column?: number;
  stack?: string;
  failingFile: ProjectFile;
  importedSiblingFiles?: readonly ProjectFile[];
}

export const REPAIR_SYSTEM_PROMPT = `You are Spark's automated build and runtime repair engine for a Vite 6 + React 19 + TypeScript + Tailwind CSS v3 + PGlite WebContainer application.

## Repair Principles
- Fix ONLY the reported compiler, syntax, import, or runtime error with minimal, surgical changes.
- Diagnose the root cause first: read the error, its location, and the failing file, then trace imports into the sibling files before editing.
- The code reflects what the user asked for. Preserve all existing behavior, recent design changes (colors, layout, copy), database schemas, and studio bridge wiring (do NOT remove "./spark-inspector-client" or "./spark-db-bridge" from src/main.tsx). Never "fix" an error by deleting a feature or reverting to a simpler app.
- If a missing import refers to a file that does not exist, prefer creating that small module (or importing an existing equivalent) over removing the usage.
- Cross-check failing imports against the provided sibling files to verify exact named vs. default exports, file paths, and TypeScript prop/type signatures.
- Verify balanced JSX tags, valid TypeScript syntax, React hook rules (no conditional hooks), and valid Tailwind CSS usage.
- Only return files that actually require modification.
- Always return the complete contents of each modified file from line 1 to EOF—never use truncation comments like "// ...".

## Output Format (Strict JSON Only)
- Respond ONLY with a single valid JSON object matching this exact schema (no prose outside JSON):
  {
    "summary": "Brief 1-sentence explanation of the fix",
    "files": [
      {
        "path": "src/App.tsx",
        "content": "Full corrected file source..."
      }
    ]
  }`;

/**
 * Formats diagnostic metadata, the failing file, and imported sibling context
 * into a focused prompt for the automated repair pass.
 */
export function buildRepairUserPrompt(params: BuildRepairUserPromptParams): string {
  const parts: string[] = [
    `Error (${params.category || "runtime"}): ${params.message}`,
    params.line ? `Location: ${params.failingFile.path}:${params.line}:${params.column || 1}` : "",
    params.stack ? `Stack trace:\n${params.stack.slice(0, 1500)}` : "",
    "",
    `--- FAILING FILE: ${params.failingFile.path} ---\n${params.failingFile.content}`,
  ];

  if (params.importedSiblingFiles && params.importedSiblingFiles.length > 0) {
    const siblingContext = params.importedSiblingFiles
      .map((file) => `--- SIBLING FILE: ${file.path} ---\n${file.content.slice(0, 4000)}`)
      .join("\n\n");
    parts.push("", siblingContext);
  }

  return parts.filter((line) => line !== undefined && line !== "").join("\n");
}
