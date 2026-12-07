import type { SnapshotFilesMap } from "@spark/shared";
import { STARTER_TEMPLATE_FILES } from "../template";

export interface BuildTemplateFilesInput {
  packageName: string;
  title: string;
  bodyClassName?: string;
  appTsx: string;
  indexCss?: string;
  extraFiles?: SnapshotFilesMap;
}

/**
 * Computes a deterministic 16-character hex digest for template source files
 * without requiring Node-only `crypto` imports so `@spark/sandbox` stays browser safe.
 */
export function computeDeterministicChecksum(files: SnapshotFilesMap): string {
  const entries = Object.entries(files).sort(([a], [b]) => a.localeCompare(b));
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (const [filePath, entry] of entries) {
    const chunk = `${filePath}\0${entry.content}\0`;
    for (let i = 0; i < chunk.length; i++) {
      const code = chunk.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }

  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `tpl-${part1}${part2}`;
}

export function buildTemplateFiles(input: BuildTemplateFilesInput): SnapshotFilesMap {
  const basePkg = JSON.parse(STARTER_TEMPLATE_FILES["package.json"]?.content ?? "{}") as {
    name?: string;
    [key: string]: unknown;
  };
  basePkg.name = input.packageName;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${input.title}</title>
  </head>
  <body class="${input.bodyClassName ?? "min-h-screen bg-slate-950 text-slate-100 antialiased"}">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

  const result: SnapshotFilesMap = {
    ...STARTER_TEMPLATE_FILES,
    "package.json": {
      content: JSON.stringify(basePkg, null, 2),
    },
    "index.html": {
      content: html,
    },
    "src/App.tsx": {
      content: input.appTsx,
    },
  };

  if (input.indexCss) {
    result["src/index.css"] = { content: input.indexCss };
  }

  if (input.extraFiles) {
    for (const [filePath, entry] of Object.entries(input.extraFiles)) {
      result[filePath] = entry;
    }
  }

  return result;
}

/**
 * Builds a template from a packed source folder (see template-sources/): every
 * source file overrides the starter file at the same path, index.html included.
 */
export function buildTemplateFilesFromSources(input: {
  packageName: string;
  title: string;
  sources: Readonly<Record<string, string>>;
}): SnapshotFilesMap {
  const { "src/App.tsx": appTsx, ...rest } = input.sources;
  if (!appTsx) {
    throw new Error(`Template source '${input.packageName}' has no src/App.tsx`);
  }
  const extraFiles: SnapshotFilesMap = Object.fromEntries(
    Object.entries(rest).map(([filePath, content]) => [filePath, { content }])
  );
  return buildTemplateFiles({
    packageName: input.packageName,
    title: input.title,
    appTsx,
    extraFiles,
  });
}
