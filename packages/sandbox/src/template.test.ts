import { describe, expect, it, vi } from "vitest";
import {
  enforceRuntimeInvariants,
  filterSourceFiles,
  isSourceFilePath,
  STARTER_TEMPLATE_FILES,
  toWebContainerFileSystemTree,
  upgradeLegacyDbTemplate,
} from "./template";

describe("sandbox starter template and file tree utilities", () => {
  it("contains essential project files in starter template", () => {
    expect(STARTER_TEMPLATE_FILES["package.json"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["vite.config.ts"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["index.html"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["src/App.tsx"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["src/main.tsx"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["plugins/spark-inspector.js"]).toBeDefined();
    expect(STARTER_TEMPLATE_FILES["src/spark-inspector-client.ts"]).toBeDefined();
  });

  it("registers spark-inspector plugin and excludes pglite from optimizeDeps in vite.config.ts", () => {
    const viteConfig = STARTER_TEMPLATE_FILES["vite.config.ts"]?.content;
    expect(viteConfig).toContain("sparkInspector");
    expect(viteConfig).toContain("plugins/spark-inspector.js");
    expect(viteConfig).toContain("optimizeDeps");
    expect(viteConfig).toContain("@electric-sql/pglite");
  });

  it("replays seed.sql only after CREATE TABLE DDL and avoids Vite HMR full reload on seed write", () => {
    const dbFile = STARTER_TEMPLATE_FILES["src/lib/db.ts"]?.content ?? "";
    const appFile = STARTER_TEMPLATE_FILES["src/App.tsx"]?.content ?? "";

    expect(dbFile).not.toContain("import.meta.glob");
    expect(dbFile).toContain('fetch("/seed.sql"');
    expect(dbFile).toContain("replaySeedIfPresent");
    expect(dbFile).toContain("write.isCreateTable");
    expect(appFile).toContain("replaySeedIfPresent()");
  });

  it("upgrades legacy pre-fix src/lib/db.ts templates while leaving custom db.ts untouched", () => {
    const legacySnapshot = {
      "src/lib/db.ts": {
        content:
          'const seedModules = import.meta.glob("/seed.sql");\nawait replaySeedIfPresent(instance);',
      },
      "seed.sql": { content: "INSERT INTO demo_items VALUES (1, 'Row');" },
    };
    const upgraded = upgradeLegacyDbTemplate(legacySnapshot);
    expect(upgraded["src/lib/db.ts"]?.content).toBe(
      STARTER_TEMPLATE_FILES["src/lib/db.ts"]?.content
    );
    expect(upgraded["seed.sql"]?.content).toBe("INSERT INTO demo_items VALUES (1, 'Row');");

    const customSnapshot = {
      "src/lib/db.ts": { content: "// Custom user db setup" },
    };
    expect(upgradeLegacyDbTemplate(customSnapshot)["src/lib/db.ts"]?.content).toBe(
      "// Custom user db setup"
    );

    const hallucinatedPgliteSnapshot = {
      "src/lib/db.ts": {
        content:
          'import { getDb, replaySeedIfPresent } from "pglite";\nexport async function createTodo() {}',
      },
    };
    const fixedCustomDb =
      upgradeLegacyDbTemplate(hallucinatedPgliteSnapshot)["src/lib/db.ts"]?.content ?? "";
    expect(fixedCustomDb).toContain("export async function getRawDb");
    expect(fixedCustomDb).toContain("export async function getDb");
    expect(fixedCustomDb).toContain("export async function createTodo()");
    expect(fixedCustomDb).not.toContain('from "pglite"');
  });

  it("filters out node_modules and build cache files correctly", () => {
    expect(isSourceFilePath("src/App.tsx")).toBe(true);
    expect(isSourceFilePath("package.json")).toBe(true);
    expect(isSourceFilePath("node_modules/react/index.js")).toBe(false);
    expect(isSourceFilePath(".vite/deps/react.js")).toBe(false);
    expect(isSourceFilePath("dist/index.js")).toBe(false);
    expect(isSourceFilePath("npm-debug.log")).toBe(false);
  });

  it("applies filterSourceFiles to remove unwanted directories", () => {
    const rawFiles = {
      "src/App.tsx": { content: "export default function App() {}" },
      "node_modules/foo/index.js": { content: "module.exports = {}" },
      "dist/bundle.js": { content: "bundle" },
    };

    const filtered = filterSourceFiles(rawFiles);
    expect(Object.keys(filtered)).toEqual(["src/App.tsx"]);
  });

  it("converts flat file map to recursive WebContainer file system tree", () => {
    const files = {
      "src/components/Card.tsx": { content: "export function Card() {}" },
      "index.html": { content: "<html/>" },
    };

    const tree = toWebContainerFileSystemTree(files);

    expect(tree["index.html"]).toBeDefined();
    const indexNode = tree["index.html"];
    expect(indexNode && "file" in indexNode).toBe(true);
    expect(tree.src).toBeDefined();
    const srcNode = tree.src;
    expect(srcNode && "directory" in srcNode).toBe(true);

    if (srcNode && "directory" in srcNode) {
      const srcDir = srcNode.directory;
      expect(srcDir.components).toBeDefined();
      const componentsNode = srcDir.components;
      expect(componentsNode && "directory" in componentsNode).toBe(true);

      if (componentsNode && "directory" in componentsNode) {
        const componentsDir = componentsNode.directory;
        expect(componentsDir["Card.tsx"]).toBeDefined();
        const cardNode = componentsDir["Card.tsx"];
        if (cardNode && "file" in cardNode) {
          expect(cardNode.file.contents).toBe("export function Card() {}");
        }
      }
    }
  });
});

describe("enforceRuntimeInvariants", () => {
  const canonicalPkg = STARTER_TEMPLATE_FILES["package.json"]?.content ?? "";
  const canonicalVite = STARTER_TEMPLATE_FILES["vite.config.ts"]?.content ?? "";

  // Captured from a real todo generation whose npm install failed in the WebContainer
  const generatedPkg = JSON.stringify({
    name: "todo-app",
    scripts: { dev: "vite" },
    dependencies: { "@electric-sql/pglite": "^0.2.0", react: "^19.0.0", "date-fns": "^4.1.0" },
    devDependencies: {
      "@vitejs/plugin-react": "^4.3.4",
      vite: "^5.0.0",
      "vite-plugin-react": "^5.0.0",
    },
  });
  const generatedVite = `import { defineConfig } from 'vite';
import react from 'vite-plugin-react';
import postcssImport from 'postcss-import';
export default defineConfig({ plugins: [react()] });`;

  it("restores the canonical toolchain while keeping packages the app imports", () => {
    const changes = enforceRuntimeInvariants({
      "package.json": generatedPkg,
      "vite.config.ts": generatedVite,
      "src/App.tsx": 'import { format } from "date-fns";\nimport { Plus } from "lucide-react";',
    });

    expect(changes["vite.config.ts"]).toBe(canonicalVite);
    const pkg = JSON.parse(changes["package.json"] ?? "{}");
    const canonical = JSON.parse(canonicalPkg);
    expect(pkg.type).toBe("module");
    expect(pkg.scripts).toMatchObject(canonical.scripts);
    expect(pkg.devDependencies).toEqual(canonical.devDependencies);
    expect(pkg.dependencies["@electric-sql/pglite"]).toBe(
      canonical.dependencies["@electric-sql/pglite"]
    );
    expect(pkg.dependencies["date-fns"]).toBe("^4.1.0");
    expect(pkg.dependencies["vite-plugin-react"]).toBeUndefined();
    expect(pkg.devDependencies["vite-plugin-react"]).toBeUndefined();
  });

  it("replaces a shadowing vite.config.js and converts a CommonJS tailwind config", () => {
    const changes = enforceRuntimeInvariants({
      "vite.config.js": generatedVite,
      "tailwind.config.js": "module.exports = { content: ['./src/**/*.tsx'] };",
    });
    expect(changes["vite.config.js"]).toBe(canonicalVite);
    expect(changes["tailwind.config.js"]).toBe("export default { content: ['./src/**/*.tsx'] };");
  });

  it("changes nothing for an untouched starter project", () => {
    const starter = Object.fromEntries(
      Object.entries(STARTER_TEMPLATE_FILES).map(([p, entry]) => [p, entry.content])
    );
    expect(enforceRuntimeInvariants(starter)).toEqual({});
  });
});

describe("spark inspector plugin early error reporter", () => {
  type HtmlTag = { tag: string; injectTo: string; children: string };
  async function loadInjectedScript(): Promise<HtmlTag> {
    const source = STARTER_TEMPLATE_FILES["plugins/spark-inspector.js"]?.content ?? "";
    const mod = (await import(
      /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(source)}`
    )) as { default: () => { transformIndexHtml: () => HtmlTag[] } };
    const [tag] = mod.default().transformIndexHtml();
    if (!tag) throw new Error("no tag injected");
    return tag;
  }

  function runInFakeFrame(script: string) {
    const listeners: Record<string, (event: unknown) => void> = {};
    const postMessage = vi.fn();
    const fakeWindow: Record<string, unknown> = {
      parent: { postMessage },
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        listeners[type] = fn;
      },
    };
    new Function("window", script)(fakeWindow);
    return { fakeWindow, listeners, postMessage };
  }

  const linkError = {
    message:
      "Uncaught SyntaxError: The requested module '/src/lib/db.ts' does not provide an export named 'getPglite'",
    filename: "https://app.local/src/App.tsx?t=1",
    lineno: 1,
    colno: 10,
  };

  it("injects a classic script before any module and reports module link errors", async () => {
    const tag = await loadInjectedScript();
    expect(tag).toMatchObject({ tag: "script", injectTo: "head-prepend" });

    const { listeners, postMessage } = runInFakeFrame(tag.children);
    listeners.error?.(linkError);

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: "sparkweb:bridge:v1",
        type: "PREVIEW_ERROR",
        payload: expect.objectContaining({
          message: linkError.message,
          filename: "https://app.local/src/App.tsx",
        }),
      }),
      "*"
    );
  });

  it("stays quiet once the inspector client has taken over error reporting", async () => {
    const tag = await loadInjectedScript();
    const { fakeWindow, listeners, postMessage } = runInFakeFrame(tag.children);
    fakeWindow.__sparkInspectorReady = true;
    listeners.error?.(linkError);
    expect(postMessage).not.toHaveBeenCalled();
  });
});
