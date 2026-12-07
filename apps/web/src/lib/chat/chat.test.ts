import { describe, expect, it } from "vitest";
import {
  buildFinalRequestText,
  buildShortTermWindow,
  collectRecentlyTouchedFiles,
  computeContextBudget,
  formatProjectMemory,
  formatSelectedElementsContext,
  type HistoryMessage,
  selectWorkspaceFiles,
} from "./context";
import { heuristicMemoryUpdate, parseMemoryResponse } from "./memory";
import { buildGenerationRequest } from "./request";
import { heuristicTitleFromPrompt, sanitizeGeneratedTitle } from "./titles";

const budget = computeContextBudget();

function turn(
  seq: number,
  role: "user" | "assistant",
  content: string,
  extra: Partial<HistoryMessage> = {}
): HistoryMessage {
  return { seq, role, content, status: "completed", ...extra };
}

describe("short-term window", () => {
  it("keeps recent turns verbatim, alternating user/assistant and ending on the assistant", () => {
    const window = buildShortTermWindow(
      [
        turn(1, "user", "Create a todo application"),
        turn(2, "assistant", "Built a todo app.", {
          toolCalls: { fileOperations: [{ path: "src/App.tsx" }, { path: "src/lib/db.ts" }] },
        }),
      ],
      budget
    );
    expect(window).toEqual([
      { role: "user", content: "Create a todo application" },
      {
        role: "assistant",
        content: "Built a todo app.\nFiles changed: src/App.tsx, src/lib/db.ts",
      },
    ]);
  });

  it("drops the oldest turns first when the token budget is exceeded", () => {
    const history: HistoryMessage[] = [];
    for (let i = 0; i < 20; i++) {
      history.push(turn(i * 2 + 1, "user", `request ${i} ${"x".repeat(2_000)}`));
      history.push(turn(i * 2 + 2, "assistant", `reply ${i}`));
    }
    const window = buildShortTermWindow(history, { historyTokens: 2_000, historyMessages: 16 });
    expect(window.length).toBeLessThan(10);
    expect(window[window.length - 1]?.content).toBe("reply 19");
    expect(window[0]?.role).toBe("user");
  });

  it("marks failed turns and fills gaps so providers never see two user turns in a row", () => {
    const window = buildShortTermWindow(
      [
        turn(1, "user", "Add dark mode"),
        turn(2, "assistant", "", { status: "failed", toolCalls: { error: "rate limited" } }),
        turn(3, "user", "Try again"),
      ],
      budget
    );
    expect(window.map((t) => t.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(window[1]?.content).toContain("failed");
    expect(window[1]?.content).toContain("rate limited");
  });

  it("notes attached images on user turns", () => {
    const window = buildShortTermWindow(
      [turn(1, "user", "Match this", { imageCount: 2 }), turn(2, "assistant", "Done.")],
      budget
    );
    expect(window[0]?.content).toContain("[Attached 2 reference images]");
  });
});

describe("workspace selection", () => {
  const files = {
    "src/App.tsx": "export default function App() {}",
    "src/components/Header.tsx": "export function Header() {}",
    "src/components/TodoList.tsx": "export function TodoList() {}",
    "src/index.css": "@tailwind base;",
    "src/spark-db-bridge.ts": "// bridge",
    "seed.sql": "INSERT ...".repeat(1_000),
  };

  it("includes whole files, excludes bridge scripts, and lists large seeds in the manifest only", () => {
    const sel = selectWorkspaceFiles(files, { prompt: "change the header", budgetChars: 50_000 });
    const shown = sel.included.map((f) => f.path);
    expect(shown).toContain("src/components/Header.tsx");
    expect(shown).not.toContain("src/spark-db-bridge.ts");
    expect(shown).not.toContain("seed.sql");
    expect(sel.manifest).toContain("seed.sql");
    expect(sel.included.every((f) => !f.truncated)).toBe(true);
  });

  it("ranks files mentioned in the prompt first and omits the rest when over budget", () => {
    const sel = selectWorkspaceFiles(files, {
      prompt: "make the todo list sortable",
      budgetChars: 30,
    });
    expect(sel.included[0]?.path).toBe("src/components/TodoList.tsx");
    expect(sel.omitted).toContain("src/App.tsx");
    expect(sel.manifest).toContain("src/App.tsx (1 lines, not shown)");
  });

  it("prioritizes files touched in recent turns", () => {
    const touched = collectRecentlyTouchedFiles([
      turn(2, "assistant", "x", { toolCalls: { fileOperations: [{ path: "src/index.css" }] } }),
    ]);
    expect(touched).toEqual(["src/index.css"]);
  });
});

describe("generation request", () => {
  it("puts long-term memory in the system prompt and images on the final user message", () => {
    const request = buildGenerationRequest({
      systemPrompt: "SYSTEM",
      prompt: "change the UI to red and blue",
      history: [turn(1, "user", "create a todo application"), turn(2, "assistant", "Built it.")],
      memory: {
        facts: ["App is a todo list backed by PGlite"],
        summary: "- Built the todo app",
        summarizedThroughSeq: 2,
        updatedAt: new Date(0).toISOString(),
        source: "model",
      },
      files: { "src/App.tsx": "export default function App() {}" },
      budget,
      images: [{ mediaType: "image/png", data: new Uint8Array([1, 2, 3]) }],
    });
    expect(request.system).toContain("App is a todo list backed by PGlite");
    expect(request.messages).toHaveLength(3);
    const last = request.messages[2];
    expect(last?.role).toBe("user");
    expect(Array.isArray(last?.content)).toBe(true);
    const parts = last?.content as Array<{ type: string; text?: string; mediaType?: string }>;
    expect(parts[0]?.text).toContain("<request>\nchange the UI to red and blue\n</request>");
    expect(parts[1]).toMatchObject({ type: "file", mediaType: "image/png" });
    expect(request.stats).toMatchObject({ hasMemory: true, imageCount: 1, historyTurns: 2 });
  });

  it("tells the model to build from scratch on an empty workspace", () => {
    const request = buildGenerationRequest({
      systemPrompt: "SYSTEM",
      prompt: "build a weather app",
      history: [],
      memory: null,
      files: {},
      budget,
    });
    expect(String(request.messages[0]?.content)).toContain('<workspace status="empty">');
    expect(String(request.messages[0]?.content)).toContain("from scratch");
  });

  it("omits the memory block when there is no memory", () => {
    expect(formatProjectMemory(null)).toBe("");
  });
});

describe("long-term memory", () => {
  it("parses fenced JSON memory responses and caps fact length", () => {
    const parsed = parseMemoryResponse(
      '```json\n{"facts": ["Primary colors are red and blue", ""], "summary": "Todo app, recolored."}\n```'
    );
    expect(parsed).toEqual({
      facts: ["Primary colors are red and blue"],
      summary: "Todo app, recolored.",
    });
    expect(parseMemoryResponse("not json")).toBeNull();
  });

  it("falls back to a rolling digest that anchors the original goal", () => {
    const first = heuristicMemoryUpdate(null, {
      seq: 2,
      userPrompt: "create a todo application",
      assistantSummary: "Built a todo app",
      filesChanged: ["src/App.tsx"],
    });
    expect(first.facts[0]).toContain("create a todo application");
    const second = heuristicMemoryUpdate(first, {
      seq: 4,
      userPrompt: "change the ui to red and blue",
      assistantSummary: "Recolored the theme",
      filesChanged: ["tailwind.config.js"],
    });
    expect(second.summary.split("\n")).toHaveLength(2);
    expect(second.summarizedThroughSeq).toBe(4);
    expect(second.source).toBe("heuristic");
  });
});

describe("titles", () => {
  it.each([
    ["build a weather app", "Weather App"],
    ["create a simple todo application where each todo has a due date", "Todo Application"],
    ["Please make me a CRM pipeline with deal stages", "CRM Pipeline"],
    ["create a landing page which consists of hero and pricing", "Landing Page"],
  ])("derives a heuristic title from %j", (prompt, expected) => {
    expect(heuristicTitleFromPrompt(prompt)).toBe(expected);
  });

  it("cleans model replies and rejects unusable ones", () => {
    expect(sanitizeGeneratedTitle('Title: "Weather Dashboard".')).toBe("Weather Dashboard");
    expect(sanitizeGeneratedTitle("\n  Habit Tracker 🔥\n")).toBe("Habit Tracker");
    expect(sanitizeGeneratedTitle("Untitled")).toBeNull();
    expect(sanitizeGeneratedTitle("")).toBeNull();
  });
});

describe("selected preview elements", () => {
  const element = {
    selector: '[data-source-loc="src/App.tsx:42:5"]',
    tagName: "button",
    file: "src/App.tsx",
    line: 42,
    textContent: "Get started",
    html: '<button class="btn">Get started</button>',
    classes: ["btn"],
  };

  it("describes each element with its source location and markup", () => {
    const text = formatSelectedElementsContext([element, { ...element, file: undefined }]);
    expect(text).toContain('<selected_elements count="2">');
    expect(text).toContain("1. <button> at src/App.tsx:42");
    expect(text).toContain("2. <button> (source location unknown)");
    expect(text).toContain('html: <button class="btn">Get started</button>');
    expect(formatSelectedElementsContext([])).toBeNull();
  });

  it("puts the elements right before the request", () => {
    const text = buildFinalRequestText({
      prompt: "Make it red",
      workspace: "<workspace/>",
      imageCount: 0,
      isEditingExistingApp: true,
      selectedElements: [element],
    });
    expect(text.indexOf("<selected_elements")).toBeGreaterThan(text.indexOf("<workspace/>"));
    expect(text.indexOf("<selected_elements")).toBeLessThan(text.indexOf("<request>"));
  });
});
