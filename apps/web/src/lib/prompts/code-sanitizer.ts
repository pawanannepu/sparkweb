import { parse as babelParse } from "@babel/parser";
import type { ProjectFile } from "@spark/shared";

const CODE_FILE_EXT_REGEX = /\.(?:tsx?|jsx?|mjs|mts)$/i;
const LEADING_FENCE_REGEX = /^\s*```[a-zA-Z0-9_.:-]*[ \t]*\r?\n/;
const TRAILING_FENCE_REGEX = /\r?\n[ \t]*```\s*$/;
const LEADING_SPARK_TAG_REGEX = /^\s*<spark_file\b[^>]*>\s*\r?\n?/i;
const TRAILING_SPARK_TAG_REGEX = /\r?\n?\s*<\/spark_file>\s*$/i;

const REACT_HOOK_NAMES = [
  "useState",
  "useEffect",
  "useCallback",
  "useMemo",
  "useRef",
  "useReducer",
  "useContext",
  "useLayoutEffect",
] as const;

export function sanitizeStreamFilePath(rawPath: string): string | null {
  const trimmed = rawPath
    .trim()
    .replace(/\\/g, "/")
    .replace(/^["'`]|["'`]$/g, "");
  if (!trimmed || trimmed.startsWith("/")) {
    return null;
  }
  const normalized = trimmed.replace(/^(?:\.\/)+/, "");
  const segments = normalized.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  return normalized;
}

/**
 * Strips markdown code fences and stray `<spark_file>` tags wrapped around streamed file content.
 */
export function stripCodeWrapperArtifacts(rawContent: string): string {
  let content = rawContent.replace(/^\uFEFF/, "");
  content = content.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
  content = content.replace(LEADING_SPARK_TAG_REGEX, "").replace(TRAILING_SPARK_TAG_REGEX, "");

  if (LEADING_FENCE_REGEX.test(content)) {
    content = content.replace(LEADING_FENCE_REGEX, "");
    content = content.replace(TRAILING_FENCE_REGEX, "");
  }

  return content.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
}

function hasImportOrLocalDeclaration(content: string, identifier: string): boolean {
  const importRegex = new RegExp(
    `import\\b[\\s\\S]*?\\b${identifier}\\b[\\s\\S]*?from\\s+["']`,
    "m"
  );
  const declRegex = new RegExp(
    `\\b(?:function|const|let|var|type|interface|class)\\s+${identifier}\\b`
  );
  return importRegex.test(content) || declRegex.test(content);
}

/**
 * Cleans streamed file content and fixes common missing utility/React imports.
 */
export function sanitizeGeneratedFileContent(filePath: string, rawContent: string): string {
  let content = stripCodeWrapperArtifacts(rawContent);

  if (!CODE_FILE_EXT_REGEX.test(filePath) || !content.trim()) {
    return content;
  }

  // Fix common LLM hallucinated package name `"pglite"` -> `"@electric-sql/pglite"`
  content = content.replace(/(from\s+["'])pglite(["'])/g, "$1@electric-sql/pglite$2");

  const injectedImports: string[] = [];

  if (/\bclsx\s*\(/.test(content) && !hasImportOrLocalDeclaration(content, "clsx")) {
    injectedImports.push('import clsx from "clsx";');
  }

  if (/\btwMerge\s*\(/.test(content) && !hasImportOrLocalDeclaration(content, "twMerge")) {
    injectedImports.push('import { twMerge } from "tailwind-merge";');
  }

  // Add missing direct React hook calls when the model forgot to import them
  const missingHooks = REACT_HOOK_NAMES.filter((hookName) => {
    const directCallRegex = new RegExp(`(?<!\\.)\\b${hookName}\\s*(?:<[^>]+>)?\\s*\\(`);
    return directCallRegex.test(content) && !hasImportOrLocalDeclaration(content, hookName);
  });

  if (missingHooks.length > 0) {
    const reactImportMatch = content.match(
      /^([ \t]*import\s+)([^;\n]+?)(\s+from\s+["']react["'];?)/m
    );
    if (reactImportMatch) {
      const fullImport = reactImportMatch[0];
      const prefix = reactImportMatch[1] ?? "import ";
      const specifier = (reactImportMatch[2] ?? "").trim();
      const suffix = reactImportMatch[3] ?? ' from "react";';

      if (specifier.includes("{") && specifier.includes("}")) {
        const updatedSpecifier = specifier.replace(/\{([^}]*)\}/, (_m, inner: string) => {
          const existing = inner
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const merged = Array.from(new Set([...existing, ...missingHooks]));
          return `{ ${merged.join(", ")} }`;
        });
        content = content.replace(fullImport, `${prefix}${updatedSpecifier}${suffix}`);
      } else if (!specifier.startsWith("*")) {
        content = content.replace(
          fullImport,
          `${prefix}${specifier}, { ${missingHooks.join(", ")} }${suffix}`
        );
      }
    } else {
      injectedImports.unshift(`import { ${missingHooks.join(", ")} } from "react";`);
    }
  }

  if (injectedImports.length > 0) {
    content = `${injectedImports.join("\n")}\n${content}`;
  }

  return content;
}

/**
 * Extracts files from fenced markdown blocks annotated with file paths
 * (e.g. `### src/App.tsx`, ```` ```tsx:src/App.tsx ````, or `// filepath: src/App.tsx`).
 */
export function extractFilesFromMarkdownBlocks(rawText: string): ProjectFile[] {
  const byPath = new Map<string, string>();

  // Pattern 1: Heading or bold label right above a fenced block
  const headedFenceRegex =
    /(?:^|\n)[ \t]*(?:#{1,4}\s+|(?:File|Path):\s*)?[*`]*([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]{1,8})[*`]*:?[ \t]*\r?\n```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```/g;

  for (const match of rawText.matchAll(headedFenceRegex)) {
    const safePath = sanitizeStreamFilePath(match[1] ?? "");
    const code = match[2] ?? "";
    if (safePath && code.trim()) {
      byPath.set(safePath, sanitizeGeneratedFileContent(safePath, code));
    }
  }

  // Pattern 2: Inline info-string path like ```tsx:src/App.tsx or ```tsx // src/App.tsx
  const infoFenceRegex =
    /```[a-zA-Z0-9_-]+(?::|\s+(?:path=|\/\/\s*)?)["']?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]{1,8})["']?[ \t]*\r?\n([\s\S]*?)\r?\n```/g;

  for (const match of rawText.matchAll(infoFenceRegex)) {
    const safePath = sanitizeStreamFilePath(match[1] ?? "");
    const code = match[2] ?? "";
    if (safePath && code.trim() && !byPath.has(safePath)) {
      byPath.set(safePath, sanitizeGeneratedFileContent(safePath, code));
    }
  }

  return Array.from(byPath.entries()).map(([path, content]) => ({ path, content }));
}

export type FileSyntaxValidationResult =
  | { valid: true }
  | { valid: false; message: string; line?: number; column?: number };

/**
 * Validates TypeScript/JavaScript/JSX/JSON syntax using @babel/parser before preview execution.
 */
export function validateGeneratedFileSyntax(
  filePath: string,
  content: string
): FileSyntaxValidationResult {
  if (filePath.endsWith(".json")) {
    try {
      JSON.parse(content);
      return { valid: true };
    } catch (err) {
      return {
        valid: false,
        message: err instanceof Error ? err.message : "Invalid JSON syntax",
      };
    }
  }

  if (!CODE_FILE_EXT_REGEX.test(filePath)) {
    return { valid: true };
  }

  const isTs = /\.tsx?$/i.test(filePath) || /\.mts$/i.test(filePath);
  const isJsx = /\.[jt]sx$/i.test(filePath);

  const plugins: Array<"typescript" | "jsx"> = [];
  if (isTs) plugins.push("typescript");
  if (isJsx) plugins.push("jsx");

  try {
    babelParse(content, {
      sourceType: "module",
      plugins,
      errorRecovery: false,
    });
    return { valid: true };
  } catch (err: unknown) {
    const babelErr = err as { message?: string; loc?: { line?: number; column?: number } };
    return {
      valid: false,
      message: babelErr?.message || `Syntax error in ${filePath}`,
      line: babelErr?.loc?.line,
      column: babelErr?.loc?.column,
    };
  }
}
