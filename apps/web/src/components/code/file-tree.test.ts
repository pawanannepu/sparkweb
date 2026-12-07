import { describe, expect, it } from "vitest";
import {
  buildFileTree,
  describeLanguage,
  detectLanguage,
  type FileTreeNode,
  flattenVisibleTree,
  getAncestorFolderPaths,
} from "./file-tree";

const names = (nodes: readonly FileTreeNode[]) => nodes.map((node) => node.name);

describe("buildFileTree", () => {
  const paths = [
    "vite.config.ts",
    "src/App.tsx",
    "src/components/WeatherIcon.tsx",
    "src/components/CurrentWeather.tsx",
    "src/lib/db.ts",
    "src/main.tsx",
    "src/index.css",
    "src/types/weather.ts",
    "package.json",
    ".gitignore",
    "index.html",
    ".github/workflows/ci.yml",
    "README.md",
  ];

  it("puts folders first, dot entries first, then case-insensitive names", () => {
    const tree = buildFileTree(paths);
    expect(names(tree)).toEqual([
      ".github",
      "src",
      ".gitignore",
      "index.html",
      "package.json",
      "README.md",
      "vite.config.ts",
    ]);
  });

  it("nests folders with the same ordering at every level", () => {
    const src = buildFileTree(paths).find((node) => node.name === "src");
    expect(src?.kind).toBe("folder");
    if (src?.kind !== "folder") return;
    expect(names(src.children)).toEqual([
      "components",
      "lib",
      "types",
      "App.tsx",
      "index.css",
      "main.tsx",
    ]);
    const components = src.children[0];
    expect(components?.kind === "folder" && names(components.children)).toEqual([
      "CurrentWeather.tsx",
      "WeatherIcon.tsx",
    ]);
    expect(components?.path).toBe("src/components");
  });

  it("sorts numbers naturally", () => {
    expect(names(buildFileTree(["file10.ts", "file2.ts", "file1.ts"]))).toEqual([
      "file1.ts",
      "file2.ts",
      "file10.ts",
    ]);
  });

  it("ignores empty paths and normalizes slashes", () => {
    const tree = buildFileTree(["", "/", "src\\a.ts"]);
    expect(tree).toHaveLength(1);
    const src = tree[0];
    expect(src?.kind === "folder" && src.children[0]?.path).toBe("src/a.ts");
  });
});

describe("flattenVisibleTree", () => {
  const tree = buildFileTree(["src/lib/db.ts", "src/App.tsx", "index.html"]);

  it("shows only top-level rows when nothing is expanded", () => {
    expect(flattenVisibleTree(tree, new Set()).map((row) => row.node.path)).toEqual([
      "src",
      "index.html",
    ]);
  });

  it("includes children of expanded folders with depth", () => {
    const rows = flattenVisibleTree(tree, new Set(["src", "src/lib"]));
    expect(rows.map((row) => [row.node.path, row.depth])).toEqual([
      ["src", 0],
      ["src/lib", 1],
      ["src/lib/db.ts", 2],
      ["src/App.tsx", 1],
      ["index.html", 0],
    ]);
    expect(rows[2]?.parentPath).toBe("src/lib");
  });
});

describe("path helpers", () => {
  it("lists ancestor folders outermost first", () => {
    expect(getAncestorFolderPaths("src/components/ui/Button.tsx")).toEqual([
      "src",
      "src/components",
      "src/components/ui",
    ]);
    expect(getAncestorFolderPaths("index.html")).toEqual([]);
  });

  it("maps extensions to Monaco languages", () => {
    expect(detectLanguage("src/App.tsx")).toBe("typescript");
    expect(detectLanguage("postcss.config.js")).toBe("javascript");
    expect(detectLanguage("package.json")).toBe("json");
    expect(detectLanguage("Dockerfile")).toBe("plaintext");
    expect(describeLanguage("src/App.tsx")).toBe("TypeScript JSX");
  });
});
