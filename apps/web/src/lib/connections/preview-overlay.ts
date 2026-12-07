/**
 * Preview only wiring for a connected database (spec 0012). Pure. Nothing here is written to
 * snapshots or published: Vercel provides the env vars and runs `api/` itself.
 */
export const CONNECTION_PLUGIN_PATH = "plugins/spark-connection.js";

type Env = Record<string, string>;
interface PreviewFile {
  path: string;
  content: string;
}
type FilesMap = Record<string, { content: string; isBinary?: boolean }>;

export function buildConnectionPlugin(env: Env): string {
  return `// Added by sparkweb to the preview only. Not part of your project or published site.
import { existsSync } from "node:fs";

const env = ${JSON.stringify(env)};

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return undefined;
  const isJson = (req.headers["content-type"] || "").includes("application/json");
  return isJson ? JSON.parse(text) : text;
}

export default function sparkConnection() {
  Object.assign(process.env, env);
  return {
    name: "spark-connection",
    configureServer(server) {
      server.middlewares.use("/api", async (req, res) => {
        const url = new URL(req.url, "http://localhost");
        const route = url.pathname.replace(/^\\/+|\\/+$/g, "");
        const hidden = route.split("/").some((part) => part.startsWith("_") || part.startsWith("."));
        const file = ["api/" + route + ".ts", "api/" + route + ".js", "api/" + route + "/index.ts"]
          .find((candidate) => existsSync(server.config.root + "/" + candidate));
        res.status = (code) => ((res.statusCode = code), res);
        res.json = (data) => {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(data));
        };
        res.send = (data) => (typeof data === "object" ? res.json(data) : res.end(data));
        if (!route || hidden || !file) return res.status(404).json({ error: "Not found" });
        try {
          const module = await server.ssrLoadModule("/" + file);
          req.query = Object.fromEntries(url.searchParams);
          req.body = await readJsonBody(req);
          await module.default(req, res);
        } catch (error) {
          server.config.logger.error(String(error && error.stack ? error.stack : error));
          if (!res.writableEnded) res.status(500).json({ error: "Server function failed" });
        }
      });
    },
  };
}
`;
}

export function patchViteConfig(content: string): string {
  if (content.includes("spark-connection") || !/plugins\s*:\s*\[/.test(content)) return content;
  const patched = content.replace(/plugins\s*:\s*\[/, "$&sparkConnection(), ");
  return `import sparkConnection from "./${CONNECTION_PLUGIN_PATH}";\n${patched}`;
}

const isViteConfig = (path: string) => /^vite\.config\.(ts|js|mjs)$/.test(path);

/** Rewrites an outgoing preview message so the sandbox keeps the connection wired. */
export function applyConnectionToMessage(
  type: string,
  payload: Record<string, unknown>,
  env: Env | null
): Record<string, unknown> {
  if (!env) return payload;

  if (type === "PREVIEW_WRITE_FILES" && Array.isArray(payload.files)) {
    const files = (payload.files as PreviewFile[]).map((file) =>
      isViteConfig(file.path) ? { ...file, content: patchViteConfig(file.content) } : file
    );
    return { ...payload, files };
  }

  if (type === "PREVIEW_BOOT" && payload.files) {
    const files = payload.files as FilesMap;
    // An empty map means "boot the starter"; adding to it would replace the starter.
    if (!Object.keys(files).some(isViteConfig)) return payload;
    const wired = Object.fromEntries(
      Object.entries(files).map(([path, entry]) => [
        path,
        isViteConfig(path) ? { ...entry, content: patchViteConfig(entry.content) } : entry,
      ])
    );
    return {
      ...payload,
      files: { ...wired, [CONNECTION_PLUGIN_PATH]: { content: buildConnectionPlugin(env) } },
    };
  }

  return payload;
}

/** Files to push into a running sandbox when the connection is added, changed or removed. */
export function connectionChangeFiles(files: FilesMap, env: Env | null): PreviewFile[] {
  const configPath = Object.keys(files).find(isViteConfig);
  if (!configPath) return [];
  const original = files[configPath]?.content ?? "";
  if (!env) return [{ path: configPath, content: original }];
  return [
    { path: CONNECTION_PLUGIN_PATH, content: buildConnectionPlugin(env) },
    { path: configPath, content: patchViteConfig(original) },
  ];
}
