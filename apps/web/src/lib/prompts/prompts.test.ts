import { describe, expect, it } from "vitest";
import { buildGenerationRequest, computeContextBudget } from "@/lib/chat";
import {
  buildOutlineUserPrompt,
  buildRepairUserPrompt,
  extractFilesFromMarkdownBlocks,
  GENERATION_SYSTEM_PROMPT,
  OUTLINE_SYSTEM_PROMPT,
  REPAIR_SYSTEM_PROMPT,
  SparkStreamParser,
  sanitizeGeneratedFileContent,
  validateGeneratedFileSyntax,
} from "./index";

describe("system prompts and prompt builders", () => {
  it("defines high-signal generation prompt invariants", () => {
    expect(GENERATION_SYSTEM_PROMPT).toContain("spark-inspector-client");
    expect(GENERATION_SYSTEM_PROMPT).toContain("spark-db-bridge");
    expect(GENERATION_SYSTEM_PROMPT).toContain("getDb");
    expect(GENERATION_SYSTEM_PROMPT).toContain("replaySeedIfPresent");
    expect(GENERATION_SYSTEM_PROMPT).toContain("<spark_summary>");
    expect(GENERATION_SYSTEM_PROMPT).toContain('<spark_file path="src/App.tsx">');
  });

  it("streams summary and file deltas incrementally with SparkStreamParser", () => {
    const parser = new SparkStreamParser();
    const ev1 = parser.push("<spark_summary>Building ");
    const ev2 = parser.push('your CRM app.</spark_summary>\n<spark_file path="src/App.tsx">\n');
    const ev3 = parser.push("export default function App() {");
    const ev4 = parser.push(" return <div />; }\n</spark_file>");

    const allEvents = [...ev1, ...ev2, ...ev3, ...ev4];
    expect(allEvents.some((e) => e.type === "summary_delta")).toBe(true);
    expect(allEvents).toContainEqual({ type: "file_start", path: "src/App.tsx" });
    expect(allEvents.some((e) => e.type === "file_delta" && e.path === "src/App.tsx")).toBe(true);
    expect(allEvents).toContainEqual({
      type: "file_complete",
      path: "src/App.tsx",
      content: "export default function App() { return <div />; }",
    });

    const finalized = parser.finalize();
    expect(finalized.summary).toBe("Building your CRM app.");
    expect(finalized.files).toEqual([
      { path: "src/App.tsx", content: "export default function App() { return <div />; }" },
    ]);
  });

  it("falls back to JSON payload extraction if model emits JSON instead of tags", () => {
    const parser = new SparkStreamParser();
    parser.push(
      JSON.stringify({
        summary: "Built JSON fallback app",
        files: [{ path: "src/App.tsx", content: "export default function App() { return null; }" }],
      })
    );

    const finalized = parser.finalize();
    expect(finalized.summary).toBe("Built JSON fallback app");
    expect(finalized.files).toHaveLength(1);
    expect(finalized.fallbackEvents.some((e) => e.type === "file_complete")).toBe(true);
  });

  it("builds a multi-turn generation request with history, outline, and whole workspace files while excluding studio bridge scripts", () => {
    const request = buildGenerationRequest({
      systemPrompt: GENERATION_SYSTEM_PROMPT,
      prompt: "Add a search filter to the table",
      confirmedOutlineContext: "Confirmed palette: #2563EB",
      memory: null,
      budget: computeContextBudget(),
      history: [
        { seq: 1, role: "user", content: "Build an invoice tracker", status: "completed" },
        {
          seq: 2,
          role: "assistant",
          content: "Created invoices table and UI.",
          status: "completed",
          toolCalls: { fileOperations: [{ path: "src/App.tsx" }] },
        },
      ],
      files: {
        "plugins/spark-inspector.js": "// internal plugin",
        "src/spark-inspector-client.ts": "// internal inspector",
        "src/spark-db-bridge.ts": "// internal bridge",
        "src/App.tsx": "export default function App() { return null; }",
        "package.json": '{"name":"spark-app"}',
        "src/lib/db.ts": "export async function getDb() {}",
      },
    });

    expect(request.messages).toHaveLength(3);
    expect(request.messages[0]).toEqual({ role: "user", content: "Build an invoice tracker" });
    expect(request.messages[1]?.role).toBe("assistant");
    expect(String(request.messages[1]?.content)).toContain("Files changed: src/App.tsx");
    const finalText = String(request.messages[2]?.content);
    expect(finalText).toContain("<request>\nAdd a search filter to the table\n</request>");
    expect(finalText).toContain("Confirmed palette: #2563EB");
    expect(finalText).toContain('<file path="package.json">');
    expect(finalText).toContain('<file path="src/App.tsx">');
    expect(finalText).toContain('<file path="src/lib/db.ts">');
    expect(finalText).toContain("follow-up on the existing app");
    expect(finalText).not.toContain("plugins/spark-inspector.js");
    expect(finalText).not.toContain("src/spark-inspector-client.ts");
    expect(finalText).not.toContain("src/spark-db-bridge.ts");
  });

  it("defines repair prompt invariants and formats sibling context", () => {
    expect(REPAIR_SYSTEM_PROMPT).toContain("minimal, surgical changes");
    expect(REPAIR_SYSTEM_PROMPT).toContain("spark-inspector-client");

    const prompt = buildRepairUserPrompt({
      category: "import",
      message: "Module './utils' has no exported member 'formatDate'",
      line: 12,
      column: 10,
      failingFile: { path: "src/App.tsx", content: "import { formatDate } from './utils';" },
      importedSiblingFiles: [{ path: "src/utils.ts", content: "export function formatDay() {}" }],
    });

    expect(prompt).toContain("Error (import):");
    expect(prompt).toContain("Location: src/App.tsx:12:10");
    expect(prompt).toContain("--- FAILING FILE: src/App.tsx ---");
    expect(prompt).toContain("--- SIBLING FILE: src/utils.ts ---");
  });

  it("defines outline system prompt with untrusted XML boundary", () => {
    expect(OUTLINE_SYSTEM_PROMPT).toContain("<untrusted-website-reference>");
    expect(OUTLINE_SYSTEM_PROMPT).toContain("#RRGGBB");

    const prompt = buildOutlineUserPrompt({
      promptText: "Match this landing page",
      sanitizedUrlContextXml: '<untrusted-website-reference url="https://example.com" />',
    });

    expect(prompt).toContain("Creator prompt: Match this landing page");
    expect(prompt).toContain('<untrusted-website-reference url="https://example.com" />');
  });

  it("strips markdown fences, injects missing clsx/React imports, and extracts markdown blocks", () => {
    const parser = new SparkStreamParser();
    parser.push(
      '<spark_file path="src/App.tsx" lang="tsx">\n```tsx\nexport default function App() {\n  const [n, setN] = useState(0);\n  return <div className={clsx("p-4", n > 0 && "text-white")}>{n}</div>;\n}\n```\n</spark_file>'
    );

    const finalized = parser.finalize();
    expect(finalized.files).toHaveLength(1);
    const code = finalized.files[0]?.content ?? "";
    expect(code).not.toContain("```");
    expect(code).toContain('import clsx from "clsx";');
    expect(code).toContain('import { useState } from "react";');

    const validation = validateGeneratedFileSyntax("src/App.tsx", code);
    expect(validation).toEqual({ valid: true });

    const mdExtracted = extractFilesFromMarkdownBlocks(
      "Here are the files:\n### `src/TodoItem.tsx`\n```tsx\nexport function TodoItem() { return <li>Item</li>; }\n```"
    );
    expect(mdExtracted).toEqual([
      { path: "src/TodoItem.tsx", content: "export function TodoItem() { return <li>Item</li>; }" },
    ]);
  });

  it("detects unclosed JSX tags via Babel parser before preview runs", () => {
    const broken = `import React from "react";
export default function App() {
  return (
    <div>
      <>
        <span>Hello
      </>
    </div>
  );
}`;
    const result = validateGeneratedFileSyntax("src/App.tsx", broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.message).toContain("JSX");
      expect(result.line).toBe(7);
    }

    const sanitized = sanitizeGeneratedFileContent("src/App.tsx", "```tsx\nconst a = 1;\n```");
    expect(sanitized).toBe("const a = 1;");
  });
});
