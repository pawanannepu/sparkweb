"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { FileIcon, FolderIcon } from "./FileIcon";
import { buildFileTree, flattenVisibleTree, type VisibleTreeRow } from "./file-tree";

export interface FileExplorerProps {
  paths: readonly string[];
  selectedPath: string;
  expandedFolders: ReadonlySet<string>;
  streamingPaths: ReadonlySet<string>;
  onToggleFolder: (folderPath: string, expand?: boolean) => void;
  onOpenFile: (filePath: string) => void;
}

const INDENT_PX = 12;
const BASE_PADDING_PX = 8;

export function FileExplorer({
  paths,
  selectedPath,
  expandedFolders,
  streamingPaths,
  onToggleFolder,
  onOpenFile,
}: FileExplorerProps) {
  const tree = useMemo(() => buildFileTree(paths), [paths]);
  const rows = useMemo(() => flattenVisibleTree(tree, expandedFolders), [tree, expandedFolders]);
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  const activePath =
    focusedPath && rows.some((row) => row.node.path === focusedPath)
      ? focusedPath
      : rows.some((row) => row.node.path === selectedPath)
        ? selectedPath
        : (rows[0]?.node.path ?? null);

  const focusRow = (path: string | undefined) => {
    if (!path) return;
    setFocusedPath(path);
    rowRefs.current.get(path)?.focus();
  };

  const activate = (row: VisibleTreeRow) => {
    setFocusedPath(row.node.path);
    if (row.node.kind === "folder") onToggleFolder(row.node.path);
    else onOpenFile(row.node.path);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    row: VisibleTreeRow,
    index: number
  ) => {
    const { node } = row;
    const isExpanded = node.kind === "folder" && expandedFolders.has(node.path);
    switch (event.key) {
      case "ArrowDown":
        focusRow(rows[index + 1]?.node.path);
        break;
      case "ArrowUp":
        focusRow(rows[index - 1]?.node.path);
        break;
      case "Home":
        focusRow(rows[0]?.node.path);
        break;
      case "End":
        focusRow(rows[rows.length - 1]?.node.path);
        break;
      case "ArrowRight":
        if (node.kind !== "folder") return;
        if (isExpanded) focusRow(rows[index + 1]?.node.path);
        else onToggleFolder(node.path, true);
        break;
      case "ArrowLeft":
        if (isExpanded) onToggleFolder(node.path, false);
        else focusRow(row.parentPath ?? undefined);
        break;
      case "Enter":
      case " ":
        activate(row);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div role="tree" aria-label="Project files" className="group/tree py-1 text-sm">
      {rows.map((row, index) => {
        const { node, depth } = row;
        const isFolder = node.kind === "folder";
        const isExpanded = isFolder && expandedFolders.has(node.path);
        const isSelected = !isFolder && node.path === selectedPath;
        const isStreaming = !isFolder && streamingPaths.has(node.path);

        return (
          <div
            key={node.path}
            ref={(el) => {
              if (el) rowRefs.current.set(node.path, el);
              else rowRefs.current.delete(node.path);
            }}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={isFolder ? isExpanded : undefined}
            aria-selected={isSelected}
            tabIndex={node.path === activePath ? 0 : -1}
            title={node.path}
            onClick={() => activate(row)}
            onFocus={() => setFocusedPath(node.path)}
            onKeyDown={(event) => handleKeyDown(event, row, index)}
            className={cn(
              "relative flex h-[22px] cursor-pointer select-none items-center gap-1.5 pr-2 outline-none",
              "focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
              isSelected
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            )}
            style={{ paddingLeft: BASE_PADDING_PX + depth * INDENT_PX }}
          >
            {Array.from({ length: depth }, (_, guideIndex) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: guides are positional
                key={guideIndex}
                aria-hidden="true"
                className="absolute inset-y-0 w-px bg-border/70 opacity-0 transition-opacity group-hover/tree:opacity-100"
                style={{ left: BASE_PADDING_PX + 7 + guideIndex * INDENT_PX }}
              />
            ))}
            {isFolder ? (
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 shrink-0 transition-transform duration-100",
                  isExpanded && "rotate-90"
                )}
                aria-hidden="true"
              />
            ) : (
              <span className="w-3.5 shrink-0" aria-hidden="true" />
            )}
            {isFolder ? (
              <FolderIcon name={node.name} isOpen={isExpanded} />
            ) : isStreaming ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-ember-400"
                aria-hidden="true"
              />
            ) : (
              <FileIcon path={node.path} />
            )}
            <span className={cn("truncate", isSelected && "font-medium")}>{node.name}</span>
          </div>
        );
      })}
    </div>
  );
}
