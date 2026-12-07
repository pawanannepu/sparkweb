"use client";

import type { SnapshotFilesMap } from "@spark/shared";
import {
  ChevronRight,
  ChevronsDownUp,
  Eye,
  EyeOff,
  FilePlus2,
  Loader2,
  Lock,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { type FormEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";
import { FileExplorer } from "./FileExplorer";
import { FileIcon } from "./FileIcon";
import { describeLanguage, getAncestorFolderPaths } from "./file-tree";
import { type CursorPosition, MonacoCodeEditor } from "./MonacoCodeEditor";

export interface CodeWorkspaceProps {
  files: SnapshotFilesMap;
  streamingFileContents?: Record<string, string>;
  activeStreamingFilePath?: string | null;
  isStreaming?: boolean;
  isLoading?: boolean;
  isAwaitingGeneration?: boolean;
  isReadOnly?: boolean;
  hasUnsavedChanges?: boolean;
  onUpdateFile: (path: string, content: string) => void;
  onSaveCheckpoint?: () => void;
}

const INTERNAL_STUDIO_PATHS = new Set([
  "plugins/spark-inspector.js",
  "src/spark-inspector-client.ts",
  "src/spark-db-bridge.ts",
]);

const EDIT_DEBOUNCE_MS = 300;

function pickInitialFilePath(files: SnapshotFilesMap): string {
  if (files["src/App.tsx"]) return "src/App.tsx";
  const userFiles = Object.keys(files)
    .filter((p) => !INTERNAL_STUDIO_PATHS.has(p))
    .sort();
  return userFiles[0] || Object.keys(files).sort()[0] || "";
}

function withAncestorsExpanded(expanded: ReadonlySet<string>, path: string): ReadonlySet<string> {
  const ancestors = getAncestorFolderPaths(path);
  if (ancestors.every((folder) => expanded.has(folder))) return expanded;
  return new Set([...expanded, ...ancestors]);
}

function withTabOpened(tabs: readonly string[], path: string): readonly string[] {
  return !path || tabs.includes(path) ? tabs : [...tabs, path];
}

export function CodeWorkspace({
  files,
  streamingFileContents = {},
  activeStreamingFilePath = null,
  isStreaming = false,
  isLoading = false,
  isAwaitingGeneration = false,
  isReadOnly = false,
  hasUnsavedChanges = false,
  onUpdateFile,
  onSaveCheckpoint,
}: CodeWorkspaceProps) {
  const { resolvedTheme } = useTheme();
  const [selectedPath, setSelectedPath] = useState<string>(() => pickInitialFilePath(files));
  const [openTabs, setOpenTabs] = useState<readonly string[]>(() =>
    withTabOpened([], pickInitialFilePath(files))
  );
  const [expandedFolders, setExpandedFolders] = useState<ReadonlySet<string>>(
    () => new Set(getAncestorFolderPaths(pickInitialFilePath(files)))
  );
  const [showInternalFiles, setShowInternalFiles] = useState(false);
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1, selectedChars: 0 });

  const debounceTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const onUpdateFileRef = useRef(onUpdateFile);
  onUpdateFileRef.current = onUpdateFile;

  const revealFile = (path: string) => {
    if (!path) return;
    setSelectedPath(path);
    setOpenTabs((tabs) => withTabOpened(tabs, path));
    setExpandedFolders((expanded) => withAncestorsExpanded(expanded, path));
  };

  // Auto-follow the file currently being written by AI streaming
  useEffect(() => {
    if (!activeStreamingFilePath) return;
    setSelectedPath(activeStreamingFilePath);
    setOpenTabs((tabs) => withTabOpened(tabs, activeStreamingFilePath));
    setExpandedFolders((expanded) => withAncestorsExpanded(expanded, activeStreamingFilePath));
  }, [activeStreamingFilePath]);

  const allPaths = useMemo(
    () => Array.from(new Set([...Object.keys(files), ...Object.keys(streamingFileContents)])),
    [files, streamingFileContents]
  );
  const pathExists = (path: string) => path in files || path in streamingFileContents;

  // Ensure selectedPath stays valid if the files map resets (rollback, new project)
  useEffect(() => {
    if (selectedPath in files || selectedPath in streamingFileContents) return;
    const fallback = pickInitialFilePath(files);
    setSelectedPath(fallback);
    setOpenTabs((tabs) => withTabOpened(tabs, fallback));
    setExpandedFolders((expanded) => withAncestorsExpanded(expanded, fallback));
  }, [files, selectedPath, streamingFileContents]);

  // Drop pending debounced edits on unmount so they never fire against a stale workspace.
  useEffect(() => {
    const timers = debounceTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const explorerPaths = useMemo(
    () => allPaths.filter((p) => showInternalFiles || !INTERNAL_STUDIO_PATHS.has(p)),
    [allPaths, showInternalFiles]
  );
  const streamingPaths = useMemo(
    () => new Set(Object.keys(streamingFileContents)),
    [streamingFileContents]
  );
  const visibleTabs = openTabs.filter(pathExists);

  const showCodeLoader =
    explorerPaths.length === 0 && (isLoading || isStreaming || isAwaitingGeneration);
  const loaderHeadline = isLoading
    ? "Loading workspace files..."
    : isStreaming
      ? "Streaming code from AI model..."
      : "Waiting for prompt to generate code...";
  const loaderDetail = isLoading
    ? "Fetching project files from database."
    : isStreaming
      ? "Creating files and writing source code live."
      : "Send a prompt in the assistant to watch files stream here in real time.";

  const isSelectedFileStreaming = selectedPath in streamingFileContents;
  const activeContent =
    (isSelectedFileStreaming
      ? streamingFileContents[selectedPath]
      : files[selectedPath]?.content) ?? "";
  const effectiveReadOnly = isReadOnly || isStreaming || isSelectedFileStreaming;
  const hasActiveFile = Boolean(selectedPath) && pathExists(selectedPath);

  const handleUserChange = (path: string, nextValue: string) => {
    const timers = debounceTimersRef.current;
    const existing = timers.get(path);
    if (existing) clearTimeout(existing);
    timers.set(
      path,
      setTimeout(() => {
        timers.delete(path);
        onUpdateFileRef.current(path, nextValue);
      }, EDIT_DEBOUNCE_MS)
    );
  };

  const toggleFolder = (folderPath: string, expand?: boolean) => {
    setExpandedFolders((expanded) => {
      const shouldExpand = expand ?? !expanded.has(folderPath);
      if (shouldExpand === expanded.has(folderPath)) return expanded;
      const next = new Set(expanded);
      if (shouldExpand) next.add(folderPath);
      else next.delete(folderPath);
      return next;
    });
  };

  const closeTab = (path: string) => {
    const index = visibleTabs.indexOf(path);
    const remaining = visibleTabs.filter((tab) => tab !== path);
    setOpenTabs(remaining);
    if (path === selectedPath) {
      setSelectedPath(remaining[Math.min(index, remaining.length - 1)] ?? "");
    }
  };

  const handleTabAuxClick = (event: MouseEvent, path: string) => {
    if (event.button === 1) {
      event.preventDefault();
      closeTab(path);
    }
  };

  const handleCreateFile = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newFilePath
      .trim()
      .replace(/\\/g, "/")
      .replace(/^[./]+/, "");
    if (!cleaned || cleaned.includes("..") || cleaned.endsWith("/")) return;

    if (!(cleaned in files)) {
      onUpdateFile(cleaned, `// ${cleaned}\n`);
    }
    revealFile(cleaned);
    setNewFilePath("");
    setIsCreatingFile(false);
  };

  const breadcrumbs = selectedPath ? selectedPath.split("/") : [];

  return (
    <section
      aria-label="Live Code Editor"
      className="flex min-h-0 flex-1 overflow-hidden bg-background"
    >
      {/* Explorer */}
      <aside
        aria-label="Explorer"
        className="flex w-60 shrink-0 flex-col border-r border-border bg-card/40"
      >
        <div className="flex h-9 shrink-0 items-center justify-between pl-4 pr-1.5">
          <h2 className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            Explorer{" "}
            <span className="ml-1 font-normal normal-case tracking-normal">
              ({explorerPaths.length})
            </span>
          </h2>
          <div className="flex items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={effectiveReadOnly}
              onClick={() => setIsCreatingFile((prev) => !prev)}
              aria-label="Create new file"
              title="New File…"
              className="h-6 w-6 text-muted-foreground"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShowInternalFiles((prev) => !prev)}
              aria-label={showInternalFiles ? "Hide studio internals" : "Show studio internals"}
              aria-pressed={showInternalFiles}
              title={showInternalFiles ? "Hide studio internals" : "Show studio internals"}
              className="h-6 w-6 text-muted-foreground"
            >
              {showInternalFiles ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setExpandedFolders(new Set())}
              aria-label="Collapse folders in explorer"
              title="Collapse Folders in Explorer"
              className="h-6 w-6 text-muted-foreground"
            >
              <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {isCreatingFile && (
          <form onSubmit={handleCreateFile} className="border-y border-border px-2 py-1.5">
            <Input
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setIsCreatingFile(false);
              }}
              placeholder="src/components/Card.tsx"
              aria-label="New file path"
              className="h-6 rounded-sm px-1.5 font-mono text-xs"
              autoFocus
            />
            <p className="mt-1 px-0.5 text-2xs text-muted-foreground">
              Enter to create · Esc to cancel
            </p>
          </form>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {showCodeLoader ? (
            <div className="flex items-center gap-2 px-4 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ember-500" />
              <span className="truncate font-mono text-2xs">
                {isLoading
                  ? "Loading files..."
                  : isStreaming
                    ? "Creating files..."
                    : "Awaiting files..."}
              </span>
            </div>
          ) : (
            <FileExplorer
              paths={explorerPaths}
              selectedPath={selectedPath}
              expandedFolders={expandedFolders}
              streamingPaths={streamingPaths}
              onToggleFolder={toggleFolder}
              onOpenFile={revealFile}
            />
          )}
        </div>
      </aside>

      {/* Editor group */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Tabs */}
        <div className="flex h-9 shrink-0 items-stretch border-b border-border bg-card/40">
          <div
            role="tablist"
            aria-label="Open files"
            className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]"
          >
            {visibleTabs.map((path) => {
              const isActive = path === selectedPath;
              const name = path.split("/").pop() ?? path;
              const isTabStreaming = path in streamingFileContents;
              return (
                <div
                  key={path}
                  className={cn(
                    "group relative flex shrink-0 items-center border-r border-border text-sm",
                    isActive
                      ? "bg-background text-foreground"
                      : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-px bg-ember-500"
                    />
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-px h-px bg-background"
                    />
                  )}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={path}
                    onClick={() => revealFile(path)}
                    onAuxClick={(e) => handleTabAuxClick(e, path)}
                    className="flex h-full items-center gap-1.5 pl-3 pr-1 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {isTabStreaming ? (
                      <Loader2
                        className="h-4 w-4 shrink-0 animate-spin text-ember-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <FileIcon path={path} />
                    )}
                    <span>{name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Close ${name}`}
                    title="Close"
                    onClick={() => closeTab(path)}
                    className={cn(
                      "mr-1.5 flex h-5 w-5 items-center justify-center rounded hover:bg-accent focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                    )}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>

          {hasUnsavedChanges && onSaveCheckpoint && !effectiveReadOnly && (
            <div className="flex shrink-0 items-center px-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onSaveCheckpoint}
                className="h-6 gap-1.5 text-xs"
              >
                <Save className="h-3 w-3" aria-hidden="true" />
                <span>Save Snapshot</span>
              </Button>
            </div>
          )}
        </div>

        {/* Breadcrumbs */}
        {hasActiveFile && !showCodeLoader && (
          <nav
            aria-label="Breadcrumb"
            className="flex h-6 shrink-0 items-center gap-0.5 overflow-hidden bg-background px-3 text-xs text-muted-foreground"
          >
            {breadcrumbs.map((segment, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <span key={`${segment}-${index.toString()}`} className="flex items-center gap-0.5">
                  {index > 0 && <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />}
                  {isLast && <FileIcon path={selectedPath} className="mr-0.5 h-3.5 w-3.5" />}
                  <span
                    className={cn("truncate", isLast && "text-foreground")}
                    aria-current={isLast ? "page" : undefined}
                  >
                    {segment}
                  </span>
                </span>
              );
            })}
            {isSelectedFileStreaming && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-ember-600 px-1.5 py-px text-2xs font-medium text-white">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Streaming live
              </span>
            )}
          </nav>
        )}

        {showCodeLoader && (
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-ember-500/30 bg-ember-500/10 text-ember-400">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">{loaderHeadline}</p>
              <p className="max-w-sm text-xs text-muted-foreground">{loaderDetail}</p>
            </div>
          </div>
        )}

        {!showCodeLoader && !hasActiveFile && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-sm text-muted-foreground">No file open</p>
            <p className="text-xs text-muted-foreground/70">
              Select a file in the explorer to start editing.
            </p>
          </div>
        )}

        <section
          aria-label={`Code editor for ${selectedPath || "workspace"}`}
          className={cn(
            "min-h-0 flex-1 overflow-hidden",
            (showCodeLoader || !hasActiveFile) && "hidden"
          )}
        >
          {hasActiveFile && (
            <MonacoCodeEditor
              path={selectedPath}
              value={activeContent}
              theme={resolvedTheme === "dark" ? "dark" : "light"}
              readOnly={effectiveReadOnly}
              onUserChange={handleUserChange}
              onCursorChange={setCursor}
            />
          )}
        </section>

        {/* Status bar */}
        <footer
          role="status"
          aria-label="Editor status"
          className="flex h-6 shrink-0 items-center justify-between gap-3 border-t border-border bg-card/60 px-3 text-2xs text-muted-foreground"
        >
          <div className="flex items-center gap-3">
            {isSelectedFileStreaming ? (
              <span className="flex items-center gap-1 text-ember-400">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Writing file…
              </span>
            ) : effectiveReadOnly ? (
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Read only
              </span>
            ) : null}
          </div>
          {hasActiveFile && (
            <div className="flex items-center gap-3">
              <span>
                Ln {cursor.line}, Col {cursor.column}
                {cursor.selectedChars > 0 && ` (${cursor.selectedChars} selected)`}
              </span>
              <span>Spaces: 2</span>
              <span>UTF-8</span>
              <span>LF</span>
              <span>{describeLanguage(selectedPath)}</span>
            </div>
          )}
        </footer>
      </div>
    </section>
  );
}
