import type { DesignOutlinePayload } from "@spark/shared";

/**
 * Deterministic App.tsx used when MOCK_AI=true or under tests, so the full generation
 * pipeline (streaming, verification, snapshots) can run without a live model.
 */
export function buildMockAppContent(params: {
  prompt: string;
  currentAppContent: string;
  confirmedOutlinePayload: DesignOutlinePayload | null;
}): string {
  const { prompt, confirmedOutlinePayload } = params;
  const lowerPrompt = prompt.toLowerCase();
  let updatedAppContent = params.currentAppContent;

  if (confirmedOutlinePayload) {
    const primaryHex = JSON.stringify(confirmedOutlinePayload.palette[0]?.hex ?? "#4F46E5");
    const enabledSections = confirmedOutlinePayload.layoutSections
      .filter((s) => s.enabled)
      .map((s) => s.name);
    const safeSummaryJson = JSON.stringify(confirmedOutlinePayload.appSummary);
    const safeFontFamilyJson = JSON.stringify(
      `${confirmedOutlinePayload.typography.headingFont}, sans-serif`
    );
    const safeSectionsJson = JSON.stringify(enabledSections);

    updatedAppContent = `import React, { useState } from "react";
import { Sparkles, CheckCircle2 } from "lucide-react";

const SECTIONS: string[] = ${safeSectionsJson};
const APP_SUMMARY = ${safeSummaryJson};
const PRIMARY_HEX = ${primaryHex};
const HEADING_FONT = ${safeFontFamilyJson};

export default function App() {
  const [activeSection, setActiveSection] = useState(SECTIONS[0] ?? "Overview");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-slate-900/80 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div
            className="h-10 w-10 rounded-xl flex items-center justify-center text-white"
            style={{ backgroundColor: PRIMARY_HEX }}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white" style={{ fontFamily: HEADING_FONT }}>
              {APP_SUMMARY}
            </h1>
            <p className="text-xs text-slate-400">Built from confirmed design outline</p>
          </div>
        </div>
        <div className="grid gap-3 mt-6">
          {SECTIONS.map((section) => (
            <button
              key={section}
              type="button"
              onClick={() => setActiveSection(section)}
              className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-950/70 text-left hover:border-slate-700 transition"
            >
              <span className="text-sm font-medium text-slate-200">{section}</span>
              {activeSection === section && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}`;
  } else if (lowerPrompt.includes("todo") || lowerPrompt.includes("task")) {
    updatedAppContent = `import React, { useState } from "react";
import { CheckSquare, Plus, Trash2, Sparkles } from "lucide-react";

interface Todo {
  id: number;
  text: string;
  completed: boolean;
}

export default function App() {
  const [todos, setTodos] = useState<Todo[]>([
    { id: 1, text: "Explore Sparkweb live preview", completed: true },
    { id: 2, text: "Build next application feature", completed: false }
  ]);
  const [input, setInput] = useState("");

  const addTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setTodos([...todos, { id: Date.now(), text: input.trim(), completed: false }]);
    setInput("");
  };

  const toggleTodo = (id: number) => {
    setTodos(todos.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const deleteTodo = (id: number) => {
    setTodos(todos.filter(t => t.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-slate-900/70 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center ring-1 ring-indigo-500/30">
            <CheckSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Tasks & Todos</h1>
            <p className="text-xs text-slate-400">Generated with Sparkweb</p>
          </div>
        </div>

        <form onSubmit={addTodo} className="flex gap-2 mb-6">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Add a new task..."
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button type="submit" className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg px-3.5 py-2 text-sm font-medium transition flex items-center gap-1">
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>

        <div className="space-y-2">
          {todos.map(todo => (
            <div key={todo.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800/80">
              <span
                onClick={() => toggleTodo(todo.id)}
                className={\`text-sm cursor-pointer select-none flex-1 \${todo.completed ? "line-through text-slate-500" : "text-slate-200"}\`}
              >
                {todo.text}
              </span>
              <button onClick={() => deleteTodo(todo.id)} className="text-slate-500 hover:text-rose-400 p-1 transition">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}`;
  } else {
    updatedAppContent = `import React, { useState } from "react";
import { Sparkles, Zap, Heart, RefreshCw } from "lucide-react";

export default function App() {
  const [likes, setLikes] = useState(0);
  const [promptSummary] = useState("${prompt.replace(/"/g, '\\"')}");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg bg-slate-900/80 border border-slate-800 rounded-2xl p-8 shadow-2xl backdrop-blur-md text-center">
        <div className="h-12 w-12 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center ring-1 ring-indigo-500/30 mx-auto mb-4">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">Live Generated Application</h1>
        <p className="text-sm text-slate-400 mb-6 font-mono bg-slate-950/80 p-3 rounded-lg border border-slate-800">
          "{promptSummary}"
        </p>

        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => setLikes(l => l + 1)}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-medium transition active:scale-95 shadow-lg shadow-indigo-600/20"
          >
            <Heart className={\`h-4 w-4 \${likes > 0 ? "fill-rose-400 text-rose-400" : ""}\`} />
            Applaud ({likes})
          </button>
        </div>
      </div>
    </div>
  );
}`;
  }
  return updatedAppContent;
}
