import type { SnapshotFilesMap } from "@spark/shared";

export const STARTER_TEMPLATE_FILES: SnapshotFilesMap = {
  "package.json": {
    content: JSON.stringify(
      {
        name: "spark-app",
        private: true,
        version: "0.1.0",
        type: "module",
        scripts: {
          dev: "vite --host",
          build: "vite build",
          preview: "vite preview",
        },
        dependencies: {
          "@electric-sql/pglite": "^0.2.14",
          clsx: "^2.1.1",
          "lucide-react": "^0.475.0",
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          "tailwind-merge": "^2.6.0",
        },
        devDependencies: {
          "@types/react": "^19.0.0",
          "@types/react-dom": "^19.0.0",
          "@vitejs/plugin-react": "^4.3.4",
          autoprefixer: "^10.4.20",
          postcss: "^8.4.49",
          tailwindcss: "^3.4.17",
          typescript: "^5.7.2",
          vite: "^6.0.7",
        },
      },
      null,
      2
    ),
  },
  "plugins/spark-inspector.js": {
    content: `// Reports errors thrown while the app's modules load. A module link error (a missing
// export, say) stops every module, including spark-inspector-client, so only a classic
// script that runs first can report it. The inspector client takes over once loaded.
const EARLY_ERROR_REPORTER = [
  "(function () {",
  "  if (!window.parent || window.parent === window) return;",
  "  window.addEventListener('error', function (event) {",
  "    if (window.__sparkInspectorReady) return;",
  "    window.parent.postMessage({",
  "      protocol: 'sparkweb:bridge:v1',",
  "      type: 'PREVIEW_ERROR',",
  "      source: 'sparkweb:sandbox',",
  "      payload: {",
  "        message: event.message || 'Uncaught error while loading the app',",
  "        filename: event.filename ? String(event.filename).split('?')[0] : undefined,",
  "        line: event.lineno,",
  "        column: event.colno,",
  "        stack: event.error && event.error.stack",
  "      },",
  "      timestamp: Date.now()",
  "    }, '*');",
  "  });",
  "})();",
].join("\\n");

// Tags every intrinsic JSX element with data-source-loc="src/File.tsx:line:col" so the
// builder's inspector can map a clicked DOM node back to its source. It runs before
// @vitejs/plugin-react and esbuild (which compile JSX away), parses with the Babel copy
// plugin-react already installs, and splices attributes in without reformatting the code.
const SOURCE_FILE = /\\.[jt]sx$/;
const TAGGABLE_MEMBER_OBJECTS = new Set(["motion", "m"]);

let babelPromise = null;
function loadBabel() {
  if (!babelPromise) {
    babelPromise = import("@babel/core").then((mod) => mod.default || mod).catch(() => null);
  }
  return babelPromise;
}

function isTaggableName(name) {
  if (!name) return false;
  if (name.type === "JSXIdentifier") return /^[a-z]/.test(name.name);
  if (name.type === "JSXMemberExpression") {
    return name.object.type === "JSXIdentifier" && TAGGABLE_MEMBER_OBJECTS.has(name.object.name);
  }
  return false;
}

function hasSourceLoc(attributes) {
  return attributes.some(
    (attr) => attr.type === "JSXAttribute" && attr.name && attr.name.name === "data-source-loc"
  );
}

function collectInsertions(ast) {
  const insertions = [];
  const stack = [ast.program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node.type !== "string") continue;
    if (node.type === "JSXOpeningElement" && isTaggableName(node.name) && !hasSourceLoc(node.attributes)) {
      insertions.push({ offset: node.name.end, line: node.loc.start.line, column: node.loc.start.column + 1 });
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "leadingComments" || key === "trailingComments" || key === "innerComments") continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child.type === "string") stack.push(child);
      } else if (value && typeof value.type === "string") {
        stack.push(value);
      }
    }
  }
  return insertions.sort((a, b) => a.offset - b.offset);
}

function toRelativePath(root, id) {
  const clean = id.split("?")[0].replace(/\\\\/g, "/");
  const base = root.replace(/\\\\/g, "/").replace(/\\/+$/, "") + "/";
  const relative = clean.startsWith(base) ? clean.slice(base.length) : clean;
  return relative.replace(/^\\/+/, "");
}

export default function sparkInspector() {
  let root = process.cwd();
  return {
    name: "vite-plugin-spark-inspector",
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml() {
      return [{ tag: "script", injectTo: "head-prepend", children: EARLY_ERROR_REPORTER }];
    },
    transform: {
      order: "pre",
      async handler(code, id) {
        const path = id.split("?")[0];
        if (!SOURCE_FILE.test(path) || path.includes("/node_modules/") || path.includes("spark-inspector-client")) {
          return null;
        }
        const babel = await loadBabel();
        if (!babel) return null;

        let ast;
        try {
          ast = await babel.parseAsync(code, {
            filename: path,
            babelrc: false,
            configFile: false,
            sourceType: "module",
            parserOpts: { plugins: ["jsx", "typescript"], errorRecovery: false },
          });
        } catch {
          // Leave syntax errors to the compiler, which reports them with a proper frame.
          return null;
        }
        if (!ast) return null;

        const insertions = collectInsertions(ast);
        if (insertions.length === 0) return null;

        const file = toRelativePath(root, path);
        let result = "";
        let cursor = 0;
        for (const insertion of insertions) {
          result += code.slice(cursor, insertion.offset);
          result += ' data-source-loc="' + file + ":" + insertion.line + ":" + insertion.column + '"';
          cursor = insertion.offset;
        }
        result += code.slice(cursor);
        return { code: result, map: null };
      },
    },
  };
}
`,
  },
  "vite.config.ts": {
    content: `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import sparkInspector from "./plugins/spark-inspector.js";

export default defineConfig({
  plugins: [react(), sparkInspector()],
  optimizeDeps: {
    exclude: ["@electric-sql/pglite"],
  },
  server: {
    host: true,
    port: 5173,
  },
});
`,
  },
  "index.html": {
    content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Sparkweb App</title>
  </head>
  <body class="min-h-screen bg-slate-950 text-slate-100 antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  },
  "src/spark-inspector-client.ts": {
    content: `// In-app DOM canvas inspector client script
let isInspectActive = false;
let hoveredElement: HTMLElement | null = null;
let selectedElement: HTMLElement | null = null;
let overlayContainer: HTMLDivElement | null = null;
let hoverBox: HTMLDivElement | null = null;
let hoverBadge: HTMLDivElement | null = null;
let selectBox: HTMLDivElement | null = null;

function postToParent(type: string, payload: Record<string, unknown> = {}) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(
      {
        protocol: "sparkweb:bridge:v1",
        type,
        source: "sparkweb:sandbox",
        payload,
        timestamp: Date.now(),
      },
      "*"
    );
  }
}

function ensureOverlays() {
  if (overlayContainer) return;
  overlayContainer = document.createElement("div");
  overlayContainer.id = "spark-inspector-overlay";
  overlayContainer.style.position = "fixed";
  overlayContainer.style.inset = "0";
  overlayContainer.style.pointerEvents = "none";
  overlayContainer.style.zIndex = "2147483647";
  overlayContainer.style.overflow = "visible";

  // Hover bounding box
  hoverBox = document.createElement("div");
  hoverBox.style.position = "absolute";
  hoverBox.style.pointerEvents = "none";
  hoverBox.style.border = "1.5px dashed #6366f1";
  hoverBox.style.backgroundColor = "rgba(99, 102, 241, 0.08)";
  hoverBox.style.display = "none";
  hoverBox.style.transition = "all 0.08s ease-out";
  hoverBox.style.boxSizing = "border-box";

  // Hover info badge
  hoverBadge = document.createElement("div");
  hoverBadge.style.position = "absolute";
  hoverBadge.style.top = "-24px";
  hoverBadge.style.left = "0";
  hoverBadge.style.backgroundColor = "#4f46e5";
  hoverBadge.style.color = "#ffffff";
  hoverBadge.style.fontSize = "10px";
  hoverBadge.style.fontWeight = "600";
  hoverBadge.style.fontFamily = "ui-monospace, monospace";
  hoverBadge.style.padding = "2px 6px";
  hoverBadge.style.borderRadius = "4px";
  hoverBadge.style.whiteSpace = "nowrap";
  hoverBadge.style.boxShadow = "0 2px 4px rgba(0,0,0,0.3)";
  hoverBox.appendChild(hoverBadge);

  // Selection bounding box
  selectBox = document.createElement("div");
  selectBox.style.position = "absolute";
  selectBox.style.pointerEvents = "none";
  selectBox.style.border = "2px solid #818cf8";
  selectBox.style.backgroundColor = "rgba(129, 140, 248, 0.12)";
  selectBox.style.display = "none";
  selectBox.style.boxSizing = "border-box";

  overlayContainer.appendChild(hoverBox);
  overlayContainer.appendChild(selectBox);
  document.body.appendChild(overlayContainer);
}

function updateElementOverlay(el: HTMLElement | null, box: HTMLDivElement | null, badge?: HTMLDivElement | null) {
  if (!el || !box) {
    if (box) box.style.display = "none";
    return;
  }
  const rect = el.getBoundingClientRect();
  box.style.display = "block";
  box.style.top = \`\${rect.top}px\`;
  box.style.left = \`\${rect.left}px\`;
  box.style.width = \`\${rect.width}px\`;
  box.style.height = \`\${rect.height}px\`;

  if (badge) {
    const tagName = el.tagName.toLowerCase();
    const classPreview = el.className && typeof el.className === "string" ? \` .\${el.className.split(" ")[0]}\` : "";
    badge.textContent = \`<\${tagName}\${classPreview}> \${Math.round(rect.width)} × \${Math.round(rect.height)}\`;
  }
}

function getRelevantStyles(el: HTMLElement): Record<string, string> {
  const cs = window.getComputedStyle(el);
  return {
    backgroundColor: cs.backgroundColor,
    color: cs.color,
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    textAlign: cs.textAlign,
    lineHeight: cs.lineHeight,
    paddingTop: cs.paddingTop,
    paddingRight: cs.paddingRight,
    paddingBottom: cs.paddingBottom,
    paddingLeft: cs.paddingLeft,
    marginTop: cs.marginTop,
    marginRight: cs.marginRight,
    marginBottom: cs.marginBottom,
    marginLeft: cs.marginLeft,
    display: cs.display,
    flexDirection: cs.flexDirection,
    justifyContent: cs.justifyContent,
    alignItems: cs.alignItems,
    borderRadius: cs.borderRadius,
    borderWidth: cs.borderWidth,
    borderColor: cs.borderColor,
    gap: cs.gap,
  };
}

function parseSourceLoc(el: HTMLElement) {
  const raw = el.getAttribute("data-source-loc");
  if (!raw) return undefined;
  const parts = raw.split(":");
  if (parts.length >= 3) {
    return {
      file: parts[0] || "",
      line: parseInt(parts[1] || "1", 10),
      column: parseInt(parts[2] || "1", 10),
    };
  }
  return undefined;
}

function isLeafTextNode(el: HTMLElement): boolean {
  if (el.children.length > 0) return false;
  return Boolean(el.textContent && el.textContent.trim().length > 0);
}

// Resolves the element under the pointer to the nearest one tagged with its source
// location, so clicks on an icon or a text span land on the element the code declares.
function resolveTarget(clientX: number, clientY: number): HTMLElement | null {
  const raw = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  if (!raw || overlayContainer?.contains(raw)) return null;
  const tagged = raw.closest("[data-source-loc]") as HTMLElement | null;
  const target = tagged ?? raw;
  if (target === document.body || target === document.documentElement) return null;
  return target;
}

function describeHtml(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.removeAttribute("data-spark-temp-style");
  clone.querySelectorAll("[data-source-loc]").forEach((node) => node.removeAttribute("data-source-loc"));
  clone.removeAttribute("data-source-loc");
  const html = clone.outerHTML.replace(/\\s+/g, " ").trim();
  return html.length > 600 ? \`\${html.slice(0, 600)}…\` : html;
}

function selectorFor(el: HTMLElement): string {
  const loc = el.getAttribute("data-source-loc");
  if (loc) return \`[data-source-loc="\${loc}"]\`;
  if (el.id) return \`#\${el.id}\`;
  return el.tagName.toLowerCase();
}

function handleMouseMove(e: MouseEvent) {
  if (!isInspectActive) return;
  const target = resolveTarget(e.clientX, e.clientY);
  if (!target) {
    hoveredElement = null;
    updateElementOverlay(null, hoverBox, hoverBadge);
    return;
  }
  if (target === hoveredElement) return;

  hoveredElement = target;
  updateElementOverlay(target, hoverBox, hoverBadge);

  const rect = target.getBoundingClientRect();
  postToParent("PREVIEW_ELEMENT_HOVER", {
    rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
    tagName: target.tagName.toLowerCase(),
    classes: typeof target.className === "string" ? target.className.split(/\\s+/).filter(Boolean) : [],
  });
}

// While inspecting, the app must not react to presses: a button's onMouseDown or a
// link's navigation would otherwise fire, or re-render the element away mid-click.
function swallowPointer(e: Event) {
  if (!isInspectActive) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

function handleMouseLeave() {
  hoveredElement = null;
  updateElementOverlay(null, hoverBox, hoverBadge);
}

function handleClick(e: MouseEvent) {
  if (!isInspectActive) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  const target = resolveTarget(e.clientX, e.clientY);
  if (!target) return;

  selectedElement = target;
  updateElementOverlay(target, selectBox);

  const rect = target.getBoundingClientRect();
  const source = parseSourceLoc(target);
  const classes = typeof target.className === "string" ? target.className.split(/\\s+/).filter(Boolean) : [];
  const styles = getRelevantStyles(target);
  const isLeaf = isLeafTextNode(target);
  const isEditable = Boolean(source?.file?.startsWith("src/"));

  postToParent("PREVIEW_ELEMENT_SELECT", {
    selector: selectorFor(target),
    tagName: target.tagName.toLowerCase(),
    rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
    source,
    classes,
    styles,
    textContent: (target.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 300),
    html: describeHtml(target),
    isEditable,
    isLeafTextOnly: isLeaf,
  });
}

function handleDblClick(e: MouseEvent) {
  if (!isInspectActive) return;
  const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
  if (!target || !isLeafTextNode(target)) return;

  const source = parseSourceLoc(target);
  if (!source?.file?.startsWith("src/")) return;

  e.preventDefault();
  e.stopPropagation();

  target.contentEditable = "true";
  target.focus();

  const commit = () => {
    target.contentEditable = "false";
    const text = target.textContent || "";
    const selector = target.getAttribute("data-source-loc")
      ? \`[data-source-loc="\${target.getAttribute("data-source-loc")}"]\`
      : target.tagName.toLowerCase();

    postToParent("PREVIEW_UPDATE_TEXT", {
      selector,
      text,
    });
  };

  const onKeyDown = (ke: KeyboardEvent) => {
    if (ke.key === "Enter" && !ke.shiftKey) {
      ke.preventDefault();
      target.blur();
    }
  };

  target.addEventListener("blur", commit, { once: true });
  target.addEventListener("keydown", onKeyDown);
}

// Route sync: keeps the builder's address bar in step with the app and lets it navigate.
function currentRoute(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

let lastReportedRoute = "";
function reportRoute() {
  const route = currentRoute();
  if (route === lastReportedRoute) return;
  lastReportedRoute = route;
  postToParent("PREVIEW_NAVIGATE", { path: route });
}

function navigateTo(target: string) {
  let url: URL;
  try {
    url = new URL(target, window.location.origin);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin) return;
  const next = url.pathname + url.search + url.hash;
  if (next === currentRoute()) return;
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    window.location.hash = url.hash;
    return;
  }
  // Client-side routers (React Router, wouter, TanStack) all follow popstate.
  window.history.pushState(window.history.state, "", next);
  window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
}

const sparkHistory = window.history as History & { __sparkRouteSync?: boolean };
if (!sparkHistory.__sparkRouteSync) {
  sparkHistory.__sparkRouteSync = true;
  const originalPush = sparkHistory.pushState.bind(sparkHistory);
  const originalReplace = sparkHistory.replaceState.bind(sparkHistory);
  sparkHistory.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    originalPush(data, unused, url);
    queueMicrotask(reportRoute);
  };
  sparkHistory.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    originalReplace(data, unused, url);
    queueMicrotask(reportRoute);
  };
  window.addEventListener("popstate", reportRoute);
  window.addEventListener("hashchange", reportRoute);
}
// Also announces that the app (and this client) has loaded, so the host can restore state.
reportRoute();

function handleScrollOrResize() {
  if (hoveredElement) updateElementOverlay(hoveredElement, hoverBox, hoverBadge);
  if (selectedElement) updateElementOverlay(selectedElement, selectBox);
}

// Window Message Listener for Host Commands
window.addEventListener("message", (event: MessageEvent) => {
  const data = event.data;
  if (!data || typeof data !== "object" || data.protocol !== "sparkweb:bridge:v1") return;

  if (data.type === "PREVIEW_INSPECT_MODE") {
    isInspectActive = Boolean(data.payload?.enabled);
    ensureOverlays();
    if (isInspectActive) {
      window.addEventListener("mousemove", handleMouseMove, true);
      window.addEventListener("pointerdown", swallowPointer, true);
      window.addEventListener("mousedown", swallowPointer, true);
      window.addEventListener("pointerup", swallowPointer, true);
      window.addEventListener("mouseup", swallowPointer, true);
      window.addEventListener("submit", swallowPointer, true);
      document.documentElement.addEventListener("mouseleave", handleMouseLeave);
      document.documentElement.style.cursor = "crosshair";
      window.addEventListener("click", handleClick, true);
      window.addEventListener("dblclick", handleDblClick, true);
      window.addEventListener("scroll", handleScrollOrResize, true);
      window.addEventListener("resize", handleScrollOrResize);
    } else {
      window.removeEventListener("mousemove", handleMouseMove, true);
      window.removeEventListener("pointerdown", swallowPointer, true);
      window.removeEventListener("mousedown", swallowPointer, true);
      window.removeEventListener("pointerup", swallowPointer, true);
      window.removeEventListener("mouseup", swallowPointer, true);
      window.removeEventListener("submit", swallowPointer, true);
      document.documentElement.removeEventListener("mouseleave", handleMouseLeave);
      document.documentElement.style.cursor = "";
      window.removeEventListener("click", handleClick, true);
      window.removeEventListener("dblclick", handleDblClick, true);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
      hoveredElement = null;
      selectedElement = null;
      if (hoverBox) hoverBox.style.display = "none";
      if (selectBox) selectBox.style.display = "none";
    }
  } else if (data.type === "PREVIEW_INJECT_STYLES") {
    const payload = data.payload as { selector?: string; styles?: Record<string, string> };
    let el = selectedElement;
    if (payload.selector && (!el || !el.matches(payload.selector))) {
      el = document.querySelector(payload.selector) as HTMLElement | null;
    }
    if (el && payload.styles) {
      el.setAttribute("data-spark-temp-style", "true");
      for (const [k, v] of Object.entries(payload.styles)) {
        (el.style as unknown as Record<string, string>)[k] = v;
      }
      updateElementOverlay(el, selectBox);
    }
  } else if (data.type === "PREVIEW_NAVIGATE") {
    const target = typeof data.payload?.path === "string" ? data.payload.path : "/";
    navigateTo(target);
  } else if (data.type === "PREVIEW_UPDATE_TEXT") {
    const payload = data.payload as { selector?: string; text?: string };
    let el = selectedElement;
    if (payload.selector && (!el || !el.matches(payload.selector))) {
      el = document.querySelector(payload.selector) as HTMLElement | null;
    }
    if (el && typeof payload.text === "string") {
      el.textContent = payload.text;
      updateElementOverlay(el, selectBox);
    }
  }
});

// Window Runtime Error Listeners
window.addEventListener("error", (event) => {
  postToParent("PREVIEW_ERROR", {
    message: event.message || "Uncaught runtime error",
    filename: event.filename ? event.filename.split("?")[0].replace(/^[./]+/, "") : undefined,
    line: event.lineno,
    column: event.colno,
    stack: event.error?.stack,
  });
});

window.addEventListener("unhandledrejection", (event) => {
  postToParent("PREVIEW_ERROR", {
    message: event.reason?.message || String(event.reason) || "Unhandled promise rejection",
    stack: event.reason?.stack,
  });
});

// Hand error reporting over from the early reporter injected by plugins/spark-inspector.js
(window as unknown as { __sparkInspectorReady?: boolean }).__sparkInspectorReady = true;

// Vite HMR Support
// @ts-ignore
if (import.meta && (import.meta as any).hot) {
  // @ts-ignore
  (import.meta as any).hot.on("vite:afterUpdate", () => {
    document.querySelectorAll("[data-spark-temp-style]").forEach((el) => {
      el.removeAttribute("data-spark-temp-style");
    });
    if (selectedElement) {
      updateElementOverlay(selectedElement, selectBox);
    }
    postToParent("PREVIEW_HMR_COMPLETE", { timestamp: Date.now() });
  });

  // @ts-ignore
  (import.meta as any).hot.on("vite:error", (errPayload: any) => {
    const err = errPayload?.err || errPayload;
    postToParent("PREVIEW_ERROR", {
      message: err?.message || "Vite compilation error",
      filename: (err?.id || err?.loc?.file || "").split("?")[0].replace(/^[./]+/, ""),
      line: err?.loc?.line,
      column: err?.loc?.column,
      stack: err?.stack,
    });
  });
}
`,
  },
  "src/main.tsx": {
    content: `import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./spark-inspector-client";
import "./spark-db-bridge";

const rootElement = document.getElementById("root");
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
`,
  },
  "src/spark-db-bridge.ts": {
    content: `// In-app PGlite bridge client for Sparkweb Managed Database Viewer
import { getRawDb } from "./lib/db";

const BRIDGE_PROTOCOL = "sparkweb:bridge:v1";
const DB_TIMEOUT_MS = 10_000;

function postToParent(type: string, payload: Record<string, unknown> = {}) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(
      {
        protocol: BRIDGE_PROTOCOL,
        type,
        source: "sparkweb:sandbox",
        payload,
        timestamp: Date.now(),
      },
      "*"
    );
  }
}

export function notifyDbMutated(origin: "app" | "viewer", table?: string) {
  postToParent("DB_MUTATED_EVENT", { origin, ...(table ? { table } : {}) });
  window.dispatchEvent(
    new CustomEvent("spark:db-mutated", {
      detail: { origin, table },
    })
  );
}

function quoteIdent(id: string): string {
  if (!id) throw new Error("SQL identifier cannot be empty");
  return \`"\${id.replace(/"/g, '""')}"\`;
}

function toSqlLiteral(value: unknown, colType?: string): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return \`'\${value.toISOString().replace(/'/g, "''")}'\`;
  if (value instanceof Uint8Array) {
    const hex = Array.from(value).map((b) => b.toString(16).padStart(2, "0")).join("");
    return \`'\\\\x\${hex}'::bytea\`;
  }
  if (typeof value === "object") {
    const json = JSON.stringify(value).replace(/'/g, "''");
    return colType && colType.includes("json") ? \`'\${json}'::\${colType}\` : \`'\${json}'\`;
  }
  return \`'\${String(value).replace(/'/g, "''")}'\`;
}

function serializeRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (v instanceof Date) out[k] = v.toISOString();
      else if (typeof v === "bigint") out[k] = v.toString();
      else if (v instanceof Uint8Array) out[k] = Array.from(v);
      else out[k] = v;
    }
    return out;
  });
}

function detectWriteTable(rawSql: string): { isWrite: boolean; table?: string } {
  const cleaned = rawSql
    .replace(/--[^\\n]*/g, " ")
    .replace(/\\/\\*[\\s\\S]*?\\*\\//g, " ")
    .replace(/'(?:''|[^'])*'/g, "''")
    .trim();
  if (!cleaned) return { isWrite: false };
  const match = cleaned.match(
    /\\b(INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE\\s+(?:TABLE\\s+)?|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|ALTER\\s+TABLE|DROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?)\\s+(?:"?public"?\\.)?"?([a-zA-Z_][a-zA-Z0-9_$]*)"?/i
  );
  if (match) return { isWrite: true, table: match[2] };
  if (/\\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE)\\b/i.test(cleaned)) {
    return { isWrite: true };
  }
  return { isWrite: false };
}

async function withTimeout<T>(promise: Promise<T>, ms = DB_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(\`Query timed out after \${Math.round(ms / 1000)} seconds\`)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function introspectTables() {
  const db = await getRawDb();
  const tablesRes = await db.query<{ table_name: string }>(
    \`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name ASC\`
  );
  const colsRes = await db.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
    column_default: string | null;
    is_identity: string;
  }>(
    \`SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default, is_identity FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name ASC, ordinal_position ASC\`
  );
  const pkRes = await db.query<{ table_name: string; column_name: string }>(
    \`SELECT c.relname AS table_name, a.attname AS column_name FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey) WHERE n.nspname = 'public' AND i.indisprimary\`
  );
  const enumRes = await db.query<{ type_name: string; enum_label: string }>(
    \`SELECT t.typname AS type_name, e.enumlabel AS enum_label FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' ORDER BY t.typname ASC, e.enumsortorder ASC\`
  );

  const pkByTable = new Map<string, Set<string>>();
  for (const r of pkRes.rows) {
    const s = pkByTable.get(r.table_name) ?? new Set<string>();
    s.add(r.column_name);
    pkByTable.set(r.table_name, s);
  }

  const enumsByType = new Map<string, string[]>();
  for (const r of enumRes.rows) {
    const list = enumsByType.get(r.type_name) ?? [];
    list.push(r.enum_label);
    enumsByType.set(r.type_name, list);
  }

  const colsByTable = new Map<string, any[]>();
  for (const c of colsRes.rows) {
    const isPrimaryKey = Boolean(pkByTable.get(c.table_name)?.has(c.column_name));
    const isIdentity = c.is_identity === "YES" || Boolean(c.column_default?.startsWith("nextval("));
    const resolvedType = c.data_type === "USER-DEFINED" ? c.udt_name : c.data_type;
    const enumValues = enumsByType.get(c.udt_name);
    const list = colsByTable.get(c.table_name) ?? [];
    list.push({
      name: c.column_name,
      type: resolvedType,
      nullable: c.is_nullable === "YES",
      isPrimaryKey,
      isIdentity,
      defaultValue: c.column_default,
      ...(enumValues ? { enumValues } : {}),
    });
    colsByTable.set(c.table_name, list);
  }

  const tables = [];
  for (const t of tablesRes.rows) {
    const cols = colsByTable.get(t.table_name) ?? [];
    let rowCount = 0;
    try {
      const cnt = await db.query<{ count: number }>(\`SELECT COUNT(*)::int AS count FROM \${quoteIdent(t.table_name)}\`);
      rowCount = Number(cnt.rows[0]?.count ?? 0);
    } catch {
      rowCount = 0;
    }
    tables.push({
      name: t.table_name,
      isReadOnly: !cols.some((c) => c.isPrimaryKey),
      rowCount,
      columns: cols,
    });
  }
  return tables;
}

async function handleQuery(payload: any) {
  const start = performance.now();
  try {
    const db = await getRawDb();
    return await withTimeout((async () => {
      await db.exec("SET statement_timeout = '10s'");
      if (payload.rawSql !== undefined) {
        const trimmed = String(payload.rawSql).trim();
        if (!trimmed) {
          return { id: payload.id, rows: [], totalCount: 0, executionTimeMs: 0, columns: [], error: "SQL query cannot be empty" };
        }
        let results;
        if (payload.readOnly) {
          await db.exec("BEGIN");
          try {
            await db.exec("SET TRANSACTION READ ONLY");
            results = await db.exec(trimmed);
            await db.exec("COMMIT");
          } catch (txErr) {
            try { await db.exec("ROLLBACK"); } catch {}
            throw txErr;
          }
        } else {
          results = await db.exec(trimmed);
          const writeInfo = detectWriteTable(trimmed);
          if (writeInfo.isWrite) {
            notifyDbMutated("viewer", writeInfo.table);
          }
        }
        const last = results[results.length - 1];
        const rows = serializeRows((last?.rows as Record<string, unknown>[]) ?? []);
        const columns = last?.fields?.map((f) => f.name) ?? (rows[0] ? Object.keys(rows[0]) : []);
        return {
          id: payload.id,
          rows,
          totalCount: rows.length,
          executionTimeMs: Math.round(performance.now() - start),
          columns,
          affectedRows: last?.affectedRows,
        };
      }

      const tableName = String(payload.table || "");
      const colRes = await db.query<{ column_name: string }>(
        \`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position ASC\`,
        [tableName]
      );
      const validCols = colRes.rows.map((r) => r.column_name);
      if (validCols.length === 0) throw new Error(\`Table "\${tableName}" not found\`);

      const safeTable = quoteIdent(tableName);
      const page = Math.max(1, Number(payload.page) || 1);
      const pageSize = Math.min(Math.max(1, Number(payload.pageSize) || 25), 200);
      const offset = (page - 1) * pageSize;
      const params: unknown[] = [];
      let whereClause = "";
      const search = typeof payload.search === "string" ? payload.search.trim() : "";
      if (search) {
        params.push(\`%\${search}%\`);
        whereClause = \`WHERE (\${validCols.map((c) => \`CAST(\${quoteIdent(c)} AS TEXT) ILIKE $1\`).join(" OR ")})\`;
      }
      let orderClause = "";
      if (payload.sortColumn && validCols.includes(payload.sortColumn)) {
        orderClause = \`ORDER BY \${quoteIdent(payload.sortColumn)} \${payload.sortDirection === "desc" ? "DESC" : "ASC"}\`;
      }
      const countRes = await db.query<{ total: number }>(\`SELECT COUNT(*)::int AS total FROM \${safeTable} \${whereClause}\`, params);
      const totalCount = Number(countRes.rows[0]?.total ?? 0);
      const dataRes = await db.query(
        \`SELECT * FROM \${safeTable} \${whereClause} \${orderClause} LIMIT $\${params.length + 1} OFFSET $\${params.length + 2}\`,
        [...params, pageSize, offset]
      );
      return {
        id: payload.id,
        rows: serializeRows(dataRes.rows as Record<string, unknown>[]),
        totalCount,
        executionTimeMs: Math.round(performance.now() - start),
        columns: validCols,
      };
    })());
  } catch (err: any) {
    return {
      id: payload.id,
      rows: [],
      totalCount: 0,
      executionTimeMs: Math.round(performance.now() - start),
      error: err?.message || "Query execution failed",
    };
  }
}

async function handleMutate(payload: any) {
  if (payload.readOnly) {
    return { id: payload.id, success: false, affectedRows: 0, error: "Database is in read-only mode during active generation" };
  }
  try {
    const db = await getRawDb();
    const tables = await introspectTables();
    const tableMeta = tables.find((t) => t.name === payload.table);
    if (!tableMeta) throw new Error(\`Table "\${payload.table}" not found\`);

    const validCols = new Set(tableMeta.columns.map((c: any) => c.name));
    const pkCols = tableMeta.columns.filter((c: any) => c.isPrimaryKey).map((c: any) => c.name);
    const safeTable = quoteIdent(payload.table);

    if (payload.action === "insert") {
      const entries = Object.entries(payload.record || {}).filter(([k, v]) => validCols.has(k) && v !== undefined);
      let res;
      if (entries.length === 0) {
        res = await db.query(\`INSERT INTO \${safeTable} DEFAULT VALUES RETURNING *\`);
      } else {
        const colsSql = entries.map(([k]) => quoteIdent(k)).join(", ");
        const placeholders = entries.map((_, i) => \`$\${i + 1}\`).join(", ");
        res = await db.query(\`INSERT INTO \${safeTable} (\${colsSql}) VALUES (\${placeholders}) RETURNING *\`, entries.map(([, v]) => v));
      }
      notifyDbMutated("viewer", payload.table);
      return { id: payload.id, success: true, affectedRows: res.affectedRows ?? res.rows.length ?? 1 };
    }

    if (tableMeta.isReadOnly || pkCols.length === 0) {
      throw new Error(\`Table "\${payload.table}" has no primary key and is read only\`);
    }
    const whereEntries = Object.entries(payload.where || {}).filter(([k]) => pkCols.includes(k));
    if (whereEntries.length === 0 || whereEntries.length !== pkCols.length) {
      throw new Error("Mutations require complete primary key values in WHERE clause");
    }

    if (payload.action === "update") {
      const updateEntries = Object.entries(payload.record || {}).filter(([k, v]) => validCols.has(k) && v !== undefined);
      if (updateEntries.length === 0) throw new Error("No columns provided for update");
      const setSql = updateEntries.map(([k], i) => \`\${quoteIdent(k)} = $\${i + 1}\`).join(", ");
      const whereSql = whereEntries.map(([k], i) => \`\${quoteIdent(k)} = $\${updateEntries.length + i + 1}\`).join(" AND ");
      const res = await db.query(
        \`UPDATE \${safeTable} SET \${setSql} WHERE \${whereSql}\`,
        [...updateEntries.map(([, v]) => v), ...whereEntries.map(([, v]) => v)]
      );
      notifyDbMutated("viewer", payload.table);
      return { id: payload.id, success: true, affectedRows: res.affectedRows ?? 1 };
    }

    if (payload.action === "delete") {
      const whereSql = whereEntries.map(([k], i) => \`\${quoteIdent(k)} = $\${i + 1}\`).join(" AND ");
      const res = await db.query(\`DELETE FROM \${safeTable} WHERE \${whereSql}\`, whereEntries.map(([, v]) => v));
      notifyDbMutated("viewer", payload.table);
      return { id: payload.id, success: true, affectedRows: res.affectedRows ?? 1 };
    }

    throw new Error(\`Unsupported action: \${payload.action}\`);
  } catch (err: any) {
    return { id: payload.id, success: false, affectedRows: 0, error: err?.message || "Mutation failed" };
  }
}

async function handleExportSeed(payload: any) {
  try {
    const db = await getRawDb();
    const tables = await introspectTables();
    if (tables.length === 0) {
      return { id: payload.id, sql: "-- No tables found in public schema\\n", tableCount: 0, rowCount: 0 };
    }
    const fkRes = await db.query<{ child_table: string; parent_table: string }>(
      \`SELECT DISTINCT tc.table_name AS child_table, ccu.table_name AS parent_table FROM information_schema.table_constraints tc JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND ccu.table_schema = 'public'\`
    );
    const deps = new Map<string, Set<string>>();
    for (const t of tables) deps.set(t.name, new Set());
    for (const fk of fkRes.rows) {
      if (fk.child_table !== fk.parent_table && deps.has(fk.child_table) && deps.has(fk.parent_table)) {
        deps.get(fk.child_table)?.add(fk.parent_table);
      }
    }
    const ordered: string[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const visit = (name: string) => {
      if (visited.has(name) || visiting.has(name)) return;
      visiting.add(name);
      for (const p of Array.from(deps.get(name) ?? []).sort()) visit(p);
      visiting.delete(name);
      visited.add(name);
      ordered.push(name);
    };
    for (const t of [...tables].map((x) => x.name).sort()) visit(t);

    const tableMap = new Map(tables.map((t) => [t.name, t]));
    const lines = ["-- Sparkweb generated database seed", \`-- Exported at \${new Date().toISOString()}\`, ""];
    let rowCount = 0;

    for (const tableName of ordered) {
      const meta = tableMap.get(tableName);
      if (!meta || meta.columns.length === 0) continue;
      const pkCols = meta.columns.filter((c: any) => c.isPrimaryKey).map((c: any) => c.name);
      const orderSql = pkCols.length > 0 ? \`ORDER BY \${pkCols.map((c: string) => quoteIdent(c)).join(", ")} ASC\` : "";
      const dataRes = await db.query(\`SELECT * FROM \${quoteIdent(tableName)} \${orderSql}\`);
      if (dataRes.rows.length > 0) {
        lines.push(\`-- Table: \${tableName} (\${dataRes.rows.length} rows)\`);
        const colsSql = meta.columns.map((c: any) => quoteIdent(c.name)).join(", ");
        const suffix = pkCols.length > 0 ? " ON CONFLICT DO NOTHING" : "";
        for (const row of dataRes.rows as Record<string, unknown>[]) {
          const valsSql = meta.columns.map((c: any) => toSqlLiteral(row[c.name], c.type)).join(", ");
          lines.push(\`INSERT INTO \${quoteIdent(tableName)} (\${colsSql}) VALUES (\${valsSql})\${suffix};\`);
          rowCount++;
        }
        lines.push("");
      }
      for (const col of meta.columns) {
        if (col.isIdentity) {
          const escT = tableName.replace(/'/g, "''");
          const escC = col.name.replace(/'/g, "''");
          const qT = quoteIdent(tableName);
          const qC = quoteIdent(col.name);
          lines.push(\`SELECT setval(pg_get_serial_sequence('\${escT}', '\${escC}'), COALESCE((SELECT MAX(\${qC}) FROM \${qT}), 1), (SELECT COUNT(*) > 0 FROM \${qT}));\`);
        }
      }
    }

    const sql = \`\${lines.join("\\n").trimEnd()}\\n\`;
    if (new TextEncoder().encode(sql).byteLength > 500 * 1024) {
      throw new Error("Exported seed.sql exceeds the 500KB limit");
    }
    return { id: payload.id, sql, tableCount: ordered.length, rowCount };
  } catch (err: any) {
    return { id: payload.id, sql: "", tableCount: 0, rowCount: 0, error: err?.message || "Failed to export seed data" };
  }
}

window.addEventListener("message", async (event: MessageEvent) => {
  const data = event.data;
  if (!data || typeof data !== "object" || data.protocol !== BRIDGE_PROTOCOL) return;

  if (data.type === "DB_INTROSPECT_REQUEST") {
    try {
      const tables = await introspectTables();
      postToParent("DB_INTROSPECT_RESPONSE", { id: data.payload?.id, tables });
    } catch (err: any) {
      postToParent("DB_INTROSPECT_RESPONSE", { id: data.payload?.id, tables: [], error: err?.message || "Introspection failed" });
    }
  } else if (data.type === "DB_QUERY_REQUEST") {
    const res = await handleQuery(data.payload || {});
    postToParent("DB_QUERY_RESPONSE", res);
  } else if (data.type === "DB_MUTATE_REQUEST") {
    const res = await handleMutate(data.payload || {});
    postToParent("DB_MUTATE_RESPONSE", res);
  } else if (data.type === "DB_EXPORT_SEED_REQUEST") {
    const res = await handleExportSeed(data.payload || {});
    postToParent("DB_EXPORT_SEED_RESPONSE", res);
  }
});

// Emit DB_READY_EVENT once PGlite initializes
getRawDb()
  .then(async () => {
    const tables = await introspectTables();
    postToParent("DB_READY_EVENT", { tableCount: tables.length });
  })
  .catch(() => {
    postToParent("DB_READY_EVENT", { tableCount: 0 });
  });
`,
  },
  "src/index.css": {
    content: `@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  margin: 0;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
`,
  },
  "src/lib/db.ts": {
    content: `import { PGlite } from "@electric-sql/pglite";

let rawDbInstance: PGlite | null = null;
let wrappedDbInstance: PGlite | null = null;
let initPromise: Promise<PGlite> | null = null;
let seedReplayed = false;
let seedReplayPromise: Promise<boolean> | null = null;

function detectAppWrite(sqlText: string): { isWrite: boolean; isCreateTable: boolean; table?: string } {
  const cleaned = sqlText
    .replace(/--[^\\n]*/g, " ")
    .replace(/\\/\\*[\\s\\S]*?\\*\\//g, " ")
    .replace(/'(?:''|[^'])*'/g, "''")
    .trim();
  if (!cleaned) return { isWrite: false, isCreateTable: false };
  const isCreateTable = /\\bCREATE\\s+(?:TEMP\\s+|TEMPORARY\\s+)?TABLE\\b/i.test(cleaned);
  const match = cleaned.match(
    /\\b(INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE\\s+(?:TABLE\\s+)?|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|ALTER\\s+TABLE|DROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?)\\s+(?:"?public"?\\.)?"?([a-zA-Z_][a-zA-Z0-9_$]*)"?/i
  );
  if (match) return { isWrite: true, isCreateTable, table: match[2] };
  if (/\\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE)\\b/i.test(cleaned)) {
    return { isWrite: true, isCreateTable };
  }
  return { isWrite: false, isCreateTable };
}

function emitAppMutation(table?: string) {
  if (typeof window === "undefined") return;
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(
      {
        protocol: "sparkweb:bridge:v1",
        type: "DB_MUTATED_EVENT",
        source: "sparkweb:sandbox",
        payload: { origin: "app", ...(table ? { table } : {}) },
        timestamp: Date.now(),
      },
      "*"
    );
  }
  window.dispatchEvent(
    new CustomEvent("spark:db-mutated", { detail: { origin: "app", table } })
  );
}

function extractSeedTables(seedSql: string): string[] {
  const tables = new Set<string>();
  const regex = /\\bINSERT\\s+INTO\\s+(?:"?public"?\\.)?(?:"((?:[^"]|"")+)"|([a-zA-Z_][a-zA-Z0-9_$]*))/gi;
  let match = regex.exec(seedSql);
  while (match !== null) {
    const tableName = match[1] ? match[1].replace(/""/g, '"') : match[2];
    if (tableName) tables.add(tableName);
    match = regex.exec(seedSql);
  }
  return Array.from(tables);
}

async function fetchSeedSql(): Promise<string | null> {
  if (typeof fetch !== "function") return null;
  try {
    const res = await fetch("/seed.sql", { cache: "no-store" });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html")) return null;
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith("<")) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export async function replaySeedIfPresent(dbArg?: PGlite): Promise<boolean> {
  if (seedReplayed) return false;
  if (seedReplayPromise) return seedReplayPromise;

  seedReplayPromise = (async () => {
    try {
      const target = dbArg ?? (await getRawDb());
      const seedSql = await fetchSeedSql();
      if (!seedSql) return false;

      const requiredTables = extractSeedTables(seedSql);
      if (requiredTables.length === 0) {
        seedReplayed = true;
        return false;
      }

      const existingRes = await target.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );
      const existingSet = new Set(existingRes.rows.map((r) => r.table_name));
      if (!requiredTables.every((tbl) => existingSet.has(tbl))) {
        return false;
      }

      await target.exec(seedSql);
      seedReplayed = true;
      emitAppMutation();
      return true;
    } catch (err) {
      console.warn("Failed to replay seed.sql:", err);
      return false;
    } finally {
      seedReplayPromise = null;
    }
  })();

  return seedReplayPromise;
}

export async function getRawDb(): Promise<PGlite> {
  if (rawDbInstance) return rawDbInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const instance = new PGlite();
      await instance.waitReady;
      rawDbInstance = instance;
      return instance;
    })();
  }
  return initPromise;
}

export async function getDb(): Promise<PGlite> {
  if (wrappedDbInstance) return wrappedDbInstance;
  const raw = await getRawDb();

  wrappedDbInstance = new Proxy(raw, {
    get(target, prop, receiver) {
      if (prop === "exec") {
        return async (sql: string) => {
          const result = await target.exec(sql);
          const write = detectAppWrite(sql);
          if (write.isCreateTable && !seedReplayed) {
            await replaySeedIfPresent(target);
          }
          if (write.isWrite) {
            emitAppMutation(write.table);
          }
          return result;
        };
      }
      if (prop === "query") {
        return async (sql: string, params?: any[]) => {
          const result = await target.query(sql, params);
          const write = detectAppWrite(sql);
          if (write.isCreateTable && !seedReplayed) {
            await replaySeedIfPresent(target);
          }
          if (write.isWrite) {
            emitAppMutation(write.table);
          }
          return result;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return wrappedDbInstance;
}
`,
  },
  "src/App.tsx": {
    content: `import React, { useState, useEffect, useCallback } from "react";
import { Sparkles, Database, Layers } from "lucide-react";
import { getDb, replaySeedIfPresent } from "./lib/db";

export default function App() {
  const [dbStatus, setDbStatus] = useState<string>("Initializing PGlite...");
  const [tableCount, setTableCount] = useState<number>(0);

  const refreshSchema = useCallback(async () => {
    try {
      const db = await getDb();
      const res = await db.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );
      setTableCount(Number(res.rows[0]?.total ?? 0));
    } catch {
      // Ignore transient query errors during boot
    }
  }, []);

  useEffect(() => {
    async function initDb() {
      try {
        await getDb();
        await replaySeedIfPresent();
        setDbStatus("PGlite WASM PostgreSQL connected");
        await refreshSchema();
      } catch (err: any) {
        setDbStatus("Database: " + (err?.message || "Ready"));
      }
    }
    initDb();

    const onDbMutated = () => {
      refreshSchema();
    };
    window.addEventListener("spark:db-mutated", onDbMutated);
    return () => window.removeEventListener("spark:db-mutated", onDbMutated);
  }, [refreshSchema]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-slate-100">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl backdrop-blur-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/30">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Ready to Build</h1>
            <p className="text-xs text-slate-400">
              WebContainer Vite + React 19 + Tailwind CSS + PGlite runtime active
            </p>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-slate-300">
          Describe what you want to create in the prompt assistant, attach a UI screenshot or link,
          or edit files directly in the Code tab to watch this preview update live.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300">
            <Database className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate">{dbStatus}</span>
          </div>
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300">
            <Layers className="h-4 w-4 shrink-0 text-indigo-400" />
            <span>{tableCount} public database tables</span>
          </div>
        </div>
      </div>
    </div>
  );
}
`,
  },
  "tailwind.config.js": {
    content: `/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {},
  },
  plugins: [],
};
`,
  },
  "postcss.config.js": {
    content: `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`,
  },
};

const EXCLUDED_PATTERNS = [
  /^node_modules(\/|$)/,
  /^\.vite(\/|$)/,
  /^dist(\/|$)/,
  /^\.next(\/|$)/,
  /\.log$/,
  /^coverage(\/|$)/,
];

export function isSourceFilePath(path: string): boolean {
  const normalized = path.replace(/^\.\//, "").replace(/^\/+/, "");
  return !EXCLUDED_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function filterSourceFiles(files: SnapshotFilesMap): SnapshotFilesMap {
  const result: SnapshotFilesMap = {};
  for (const [path, entry] of Object.entries(files)) {
    if (isSourceFilePath(path)) {
      result[path] = entry;
    }
  }
  return result;
}

/**
 * Ensures `src/lib/db.ts` provides `getDb`, `getRawDb`, and `replaySeedIfPresent`
 * backed by `@electric-sql/pglite` while preserving any custom domain exports
 * (e.g. `createTodo`, `getTodos`) added by AI generation.
 */
export function mergeOrPreserveDbWrapper(content: string, canonicalDbContent: string): string {
  const isLegacyBroken =
    content.includes('import.meta.glob("/seed.sql"') &&
    content.includes("await replaySeedIfPresent(instance);");
  if (isLegacyBroken) {
    return canonicalDbContent;
  }

  const importsBrokenPglite = /\bfrom\s+["']pglite["']/.test(content);
  const importsInvalidWrapperFromPglite =
    /\bfrom\s+["'](?:@electric-sql\/)?pglite["']/.test(content) &&
    (/\bimport\s+\{[^}]*\b(?:getDb|replaySeedIfPresent|getRawDb)\b/.test(content) ||
      !content.includes("getRawDb") ||
      !content.includes("getDb"));

  if (!importsBrokenPglite && !importsInvalidWrapperFromPglite) {
    return content;
  }

  const stripped = content
    .replace(/^\s*import\s+[^;\n]*\bfrom\s+["'](?:@electric-sql\/)?pglite["'];?\s*\r?\n?/gm, "")
    .trim();

  const hasCustomExports =
    /\bexport\s+(?:async\s+)?(?:function|const|let|type|interface)\s+(?!getDb\b|getRawDb\b|replaySeedIfPresent\b)/.test(
      stripped
    );

  if (!hasCustomExports) {
    return canonicalDbContent;
  }

  return `${canonicalDbContent.trimEnd()}\n\n${stripped}\n`;
}

/** Build and studio files the preview depends on; generated versions are replaced. */
const PROTECTED_RUNTIME_PATHS = [
  "vite.config.ts",
  "postcss.config.js",
  "plugins/spark-inspector.js",
  "src/spark-inspector-client.ts",
  "src/spark-db-bridge.ts",
] as const;

/** Vite loads these before vite.config.ts, so a generated one would shadow the canonical config. */
const SHADOWING_VITE_CONFIG_PATHS = ["vite.config.js", "vite.config.mjs", "vite.config.mts"];

const IMPORT_SPECIFIER_REGEX =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'./][^"']*)["']/g;

function toPackageName(specifier: string): string | null {
  if (specifier.startsWith("node:") || specifier.startsWith("/")) return null;
  const parts = specifier.split("/");
  if (specifier.startsWith("@")) {
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return parts[0] || null;
}

function collectImportedPackages(sourceFiles: Readonly<Record<string, string>>): Set<string> {
  const imported = new Set<string>();
  for (const [filePath, content] of Object.entries(sourceFiles)) {
    const isScannable =
      /\.(?:[cm]?[jt]sx?)$/.test(filePath) &&
      !filePath.startsWith("vite.config.") &&
      !(PROTECTED_RUNTIME_PATHS as readonly string[]).includes(filePath);
    if (!isScannable) continue;
    for (const match of content.matchAll(IMPORT_SPECIFIER_REGEX)) {
      const pkg = match[1] ? toPackageName(match[1]) : null;
      if (pkg) imported.add(pkg);
    }
  }
  return imported;
}

type PackageManifest = {
  type?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
};

/**
 * Merges a generated package.json onto the canonical runtime manifest. The canonical
 * module type, scripts and dependency versions always win; the model may only add
 * packages. When `sourceFiles` is given, an added package is kept only if some source
 * file imports it, which drops hallucinated tooling such as `vite-plugin-react`.
 */
export function mergeGeneratedPackageJson(
  generatedContent: string,
  canonicalContent: string,
  sourceFiles?: Readonly<Record<string, string>>
): string {
  let generated: PackageManifest;
  try {
    generated = JSON.parse(generatedContent) as PackageManifest;
  } catch {
    return canonicalContent;
  }
  const canonical = JSON.parse(canonicalContent) as PackageManifest;
  const canonicalDeps = canonical.dependencies ?? {};
  const canonicalDevDeps = canonical.devDependencies ?? {};
  const imported = sourceFiles ? collectImportedPackages(sourceFiles) : null;

  const extras = Object.fromEntries(
    Object.entries({
      ...(generated.devDependencies ?? {}),
      ...(generated.dependencies ?? {}),
    }).filter(
      ([name]) =>
        name !== "pglite" &&
        !(name in canonicalDeps) &&
        !(name in canonicalDevDeps) &&
        (imported === null || imported.has(name))
    )
  );

  const merged: PackageManifest = {
    ...generated,
    type: canonical.type,
    scripts: { ...(generated.scripts ?? {}), ...(canonical.scripts ?? {}) },
    dependencies: { ...extras, ...canonicalDeps },
    devDependencies: { ...canonicalDevDeps },
  };
  return JSON.stringify(merged, null, 2);
}

/**
 * Returns the files whose content must change so a generated project still installs
 * and boots in the WebContainer: protected build and studio files are restored,
 * shadowing Vite configs get the canonical config, package.json keeps the canonical
 * toolchain, and a CommonJS tailwind.config.js becomes ESM (the manifest is a module).
 * Only paths that need a change are returned.
 */
export function enforceRuntimeInvariants(
  projectFiles: Readonly<Record<string, string>>,
  options: { filterUnusedPackages?: boolean } = {}
): Record<string, string> {
  const changes: Record<string, string> = {};
  const setIfChanged = (filePath: string, next: string) => {
    if (projectFiles[filePath] !== next) changes[filePath] = next;
  };

  for (const protectedPath of PROTECTED_RUNTIME_PATHS) {
    const canonical = STARTER_TEMPLATE_FILES[protectedPath]?.content;
    if (canonical !== undefined && protectedPath in projectFiles) {
      setIfChanged(protectedPath, canonical);
    }
  }

  const canonicalViteConfig = STARTER_TEMPLATE_FILES["vite.config.ts"]?.content;
  for (const shadowPath of SHADOWING_VITE_CONFIG_PATHS) {
    if (canonicalViteConfig !== undefined && shadowPath in projectFiles) {
      setIfChanged(shadowPath, canonicalViteConfig);
    }
  }

  const generatedPkg = projectFiles["package.json"];
  const canonicalPkg = STARTER_TEMPLATE_FILES["package.json"]?.content;
  if (generatedPkg !== undefined && canonicalPkg !== undefined) {
    setIfChanged(
      "package.json",
      mergeGeneratedPackageJson(
        generatedPkg,
        canonicalPkg,
        options.filterUnusedPackages === false ? undefined : projectFiles
      )
    );
  }

  const tailwindConfig = projectFiles["tailwind.config.js"];
  if (tailwindConfig !== undefined && /\bmodule\.exports\s*=/.test(tailwindConfig)) {
    setIfChanged(
      "tailwind.config.js",
      tailwindConfig.replace(/\bmodule\.exports\s*=/, "export default")
    );
  }

  return changes;
}

/**
 * Upgrade snapshots created with the legacy pre-fix starter `src/lib/db.ts`
 * or hallucinated `"pglite"` imports while preserving custom exported helpers.
 */
export function upgradeLegacyDbTemplate(files: SnapshotFilesMap): SnapshotFilesMap {
  const dbEntry = files["src/lib/db.ts"];
  const latestDbEntry = STARTER_TEMPLATE_FILES["src/lib/db.ts"];
  if (!dbEntry || !latestDbEntry) {
    return files;
  }

  const updatedContent = mergeOrPreserveDbWrapper(dbEntry.content, latestDbEntry.content);
  if (updatedContent === dbEntry.content) {
    return files;
  }

  return {
    ...files,
    "src/lib/db.ts": {
      ...dbEntry,
      content: updatedContent,
    },
  };
}

export type WebContainerFileSystemTree = {
  [name: string]:
    | {
        file: {
          contents: string | Uint8Array;
        };
      }
    | {
        directory: WebContainerFileSystemTree;
      };
};

export function toWebContainerFileSystemTree(files: SnapshotFilesMap): WebContainerFileSystemTree {
  const root: WebContainerFileSystemTree = {};

  for (const [rawPath, entry] of Object.entries(files)) {
    const cleanPath = rawPath.replace(/^[./]+/, "");
    const parts = cleanPath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let current = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!part) continue;
      if (!current[part] || !("directory" in current[part])) {
        current[part] = { directory: {} };
      }
      current = (current[part] as { directory: WebContainerFileSystemTree }).directory;
    }

    const fileName = parts[parts.length - 1];
    if (!fileName) continue;
    current[fileName] = {
      file: {
        contents: entry.content,
      },
    };
  }

  return root;
}
