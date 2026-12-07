export interface FileTreeFile {
  readonly kind: "file";
  readonly name: string;
  readonly path: string;
}

export interface FileTreeFolder {
  readonly kind: "folder";
  readonly name: string;
  readonly path: string;
  readonly children: readonly FileTreeNode[];
}

export type FileTreeNode = FileTreeFile | FileTreeFolder;

export interface VisibleTreeRow {
  readonly node: FileTreeNode;
  readonly depth: number;
  readonly parentPath: string | null;
}

const nameCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Explorer ordering used by VS Code and most IDEs: folders before files,
 * then dot-prefixed entries first, then a case-insensitive natural sort.
 */
export function compareTreeNodes(a: FileTreeNode, b: FileTreeNode): number {
  if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
  const aDot = a.name.startsWith(".");
  const bDot = b.name.startsWith(".");
  if (aDot !== bDot) return aDot ? -1 : 1;
  return nameCollator.compare(a.name, b.name) || a.name.localeCompare(b.name);
}

interface MutableFolder {
  readonly folders: Map<string, MutableFolder>;
  readonly files: Set<string>;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function freezeFolder(folder: MutableFolder, prefix: string): FileTreeNode[] {
  const folderNodes: FileTreeNode[] = Array.from(folder.folders.entries()).map(([name, child]) => {
    const path = prefix ? `${prefix}/${name}` : name;
    return { kind: "folder", name, path, children: freezeFolder(child, path) };
  });
  const fileNodes: FileTreeNode[] = Array.from(folder.files).map((name) => ({
    kind: "file",
    name,
    path: prefix ? `${prefix}/${name}` : name,
  }));
  return [...folderNodes, ...fileNodes].sort(compareTreeNodes);
}

/** Builds a sorted, immutable folder tree from flat file paths. */
export function buildFileTree(paths: readonly string[]): readonly FileTreeNode[] {
  const root: MutableFolder = { folders: new Map(), files: new Set() };

  for (const rawPath of paths) {
    const segments = normalizePath(rawPath).split("/").filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;

    const parent = segments.reduce<MutableFolder>((folder, segment) => {
      const existing = folder.folders.get(segment);
      if (existing) return existing;
      const created: MutableFolder = { folders: new Map(), files: new Set() };
      folder.folders.set(segment, created);
      return created;
    }, root);
    parent.files.add(fileName);
  }

  return freezeFolder(root, "");
}

/** Returns every folder path containing the file, outermost first. */
export function getAncestorFolderPaths(path: string): readonly string[] {
  const segments = normalizePath(path).split("/").filter(Boolean);
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join("/"));
}

/** Flattens the tree into the rows currently visible given the expanded folders. */
export function flattenVisibleTree(
  nodes: readonly FileTreeNode[],
  expandedFolders: ReadonlySet<string>,
  depth = 0,
  parentPath: string | null = null
): readonly VisibleTreeRow[] {
  return nodes.flatMap((node) => {
    const row: VisibleTreeRow = { node, depth, parentPath };
    if (node.kind === "folder" && expandedFolders.has(node.path)) {
      return [row, ...flattenVisibleTree(node.children, expandedFolders, depth + 1, node.path)];
    }
    return [row];
  });
}

export function getFileExtension(path: string): string {
  const name = path.split("/").pop() ?? path;
  const dotIndex = name.lastIndexOf(".");
  return dotIndex > 0 ? name.slice(dotIndex + 1).toLowerCase() : "";
}

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  css: "css",
  scss: "scss",
  less: "less",
  html: "html",
  md: "markdown",
  mdx: "markdown",
  sql: "sql",
  yml: "yaml",
  yaml: "yaml",
  svg: "xml",
  xml: "xml",
  sh: "shell",
};

/** Monaco language id for a path; falls back to plain text. */
export function detectLanguage(path: string): string {
  return LANGUAGE_BY_EXTENSION[getFileExtension(path)] ?? "plaintext";
}

const LANGUAGE_LABELS: Readonly<Record<string, string>> = {
  typescript: "TypeScript",
  javascript: "JavaScript",
  json: "JSON",
  css: "CSS",
  scss: "SCSS",
  less: "Less",
  html: "HTML",
  markdown: "Markdown",
  sql: "SQL",
  yaml: "YAML",
  xml: "XML",
  shell: "Shell Script",
  plaintext: "Plain Text",
};

export function describeLanguage(path: string): string {
  const extension = getFileExtension(path);
  if (extension === "tsx") return "TypeScript JSX";
  if (extension === "jsx") return "JavaScript JSX";
  const language = detectLanguage(path);
  return LANGUAGE_LABELS[language] ?? language;
}
