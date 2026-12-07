"use client";

import Editor, { type BeforeMount, type Monaco, type OnMount } from "@monaco-editor/react";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { detectLanguage } from "./file-tree";

export interface CursorPosition {
  readonly line: number;
  readonly column: number;
  readonly selectedChars: number;
}

export interface MonacoCodeEditorProps {
  path: string;
  value: string;
  theme: "dark" | "light";
  readOnly: boolean;
  /** Called only for edits the user makes, never for prop-driven updates. */
  onUserChange: (path: string, value: string) => void;
  onCursorChange?: (position: CursorPosition) => void;
}

type StandaloneEditor = Parameters<OnMount>[0];

export const SPARK_DARK_THEME = "spark-dark";
export const SPARK_LIGHT_THEME = "spark-light";

let isMonacoConfigured = false;

/** One-time Monaco setup: themes and a TypeScript service tuned for generated React apps. */
function configureMonaco(monaco: Monaco): void {
  if (isMonacoConfigured) return;
  isMonacoConfigured = true;

  monaco.editor.defineTheme(SPARK_DARK_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#0b0f19",
      "editorGutter.background": "#0b0f19",
      "editor.lineHighlightBackground": "#ece4d30a",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": "#2a429c80",
      "editorCursor.foreground": "#e8624b",
      "editorLineNumber.foreground": "#4b5468",
      "editorLineNumber.activeForeground": "#ece4d3",
      "editorIndentGuide.background1": "#1f2533",
      "editorIndentGuide.activeBackground1": "#576075",
      "editorWidget.background": "#111622",
      "editorWidget.border": "#1f2533",
      "minimap.background": "#0b0f19",
      "scrollbarSlider.background": "#ece4d314",
      "scrollbarSlider.hoverBackground": "#ece4d324",
      "editorStickyScroll.background": "#0b0f19",
    },
  });
  monaco.editor.defineTheme(SPARK_LIGHT_THEME, {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#f4efe6",
      "editorGutter.background": "#f4efe6",
      "minimap.background": "#f4efe6",
      "editorStickyScroll.background": "#f4efe6",
      "editor.lineHighlightBackground": "#17181c0a",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": "#c7d0f0",
      "editorCursor.foreground": "#d6432c",
      "editorLineNumber.foreground": "#a39c8e",
      "editorLineNumber.activeForeground": "#17181c",
      "editorWidget.background": "#ece6da",
    },
  });

  const compilerOptions = {
    target: monaco.typescript.ScriptTarget.ESNext,
    module: monaco.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.typescript.JsxEmit.ReactJSX,
    allowJs: true,
    allowNonTsExtensions: true,
    esModuleInterop: true,
    isolatedModules: true,
    strict: true,
  };
  // The sandbox resolves npm imports, Monaco cannot: keep syntax errors, drop
  // "cannot find module" noise from semantic checks.
  const diagnostics = { noSemanticValidation: true, noSyntaxValidation: false };
  monaco.typescript.typescriptDefaults.setCompilerOptions(compilerOptions);
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions(diagnostics);
  monaco.typescript.javascriptDefaults.setCompilerOptions(compilerOptions);
  monaco.typescript.javascriptDefaults.setDiagnosticsOptions(diagnostics);
}

function EditorLoading() {
  return (
    <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      <span>Loading editor…</span>
    </div>
  );
}

export function MonacoCodeEditor({
  path,
  value,
  theme,
  readOnly,
  onUserChange,
  onCursorChange,
}: MonacoCodeEditorProps) {
  const editorRef = useRef<StandaloneEditor | null>(null);
  const isApplyingPropsRef = useRef(false);
  const latestRef = useRef({ path, value, readOnly, onUserChange, onCursorChange });
  latestRef.current = { path, value, readOnly, onUserChange, onCursorChange };

  // Monaco keeps one model per path; make sure a revisited model reflects the latest
  // content (AI edits or a version rollback can land while another file is open).
  // biome-ignore lint/correctness/useExhaustiveDependencies: must re-run when the model switches with `path`
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model || model.getValue() === value) return;
    isApplyingPropsRef.current = true;
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null);
    isApplyingPropsRef.current = false;
  }, [path, value]);

  const handleBeforeMount: BeforeMount = (monaco) => configureMonaco(monaco);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorSelection((event) => {
      const model = editor.getModel();
      const selection = event.selection;
      latestRef.current.onCursorChange?.({
        line: selection.positionLineNumber,
        column: selection.positionColumn,
        selectedChars: model ? model.getValueInRange(selection).length : 0,
      });
    });
  };

  const handleChange = (nextValue: string | undefined) => {
    const latest = latestRef.current;
    if (isApplyingPropsRef.current || latest.readOnly || nextValue === undefined) return;
    if (nextValue === latest.value) return;
    latest.onUserChange(latest.path, nextValue);
  };

  return (
    <Editor
      path={path}
      value={value}
      language={detectLanguage(path)}
      theme={theme === "dark" ? SPARK_DARK_THEME : SPARK_LIGHT_THEME}
      beforeMount={handleBeforeMount}
      onMount={handleMount}
      onChange={handleChange}
      loading={<EditorLoading />}
      saveViewState
      keepCurrentModel
      options={{
        readOnly,
        readOnlyMessage: { value: "This file is read only right now." },
        automaticLayout: true,
        fontFamily: "var(--font-text), ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 13,
        lineHeight: 20,
        fontLigatures: true,
        tabSize: 2,
        minimap: { enabled: true, renderCharacters: false, maxColumn: 100 },
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        cursorBlinking: "smooth",
        cursorSmoothCaretAnimation: "on",
        renderLineHighlight: "all",
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: "active", indentation: true },
        stickyScroll: { enabled: true },
        padding: { top: 8, bottom: 8 },
        folding: true,
        showFoldingControls: "mouseover",
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        fixedOverflowWidgets: true,
      }}
    />
  );
}
