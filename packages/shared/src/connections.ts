import { z } from "zod";

/** External databases a project can connect to (spec 0012). Pure: no I/O. */
export const DATABASE_PROVIDERS = ["neon", "supabase", "firebase"] as const;
export type DatabaseProvider = (typeof DATABASE_PROVIDERS)[number];

export const DATABASE_PROVIDER_LABELS: Record<DatabaseProvider, string> = {
  neon: "Neon",
  supabase: "Supabase",
  firebase: "Firebase",
};

function decodeJwtRole(token: string): string | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = JSON.parse(json) as { role?: unknown };
    return typeof parsed.role === "string" ? parsed.role : null;
  } catch {
    return null;
  }
}

/** Supabase secret keys bypass row level security, so they must never reach a browser. */
export function isSupabaseSecretKey(key: string): boolean {
  return key.startsWith("sb_secret_") || decodeJwtRole(key) === "service_role";
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

// Hosts are restricted because the sparkweb server connects to them (SSRF guard).
const neonSchema = z.object({
  connectionString: z
    .string()
    .trim()
    .refine((value) => {
      const url = parseUrl(value);
      return (
        url !== null &&
        (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
        url.hostname.endsWith(".neon.tech") &&
        url.password !== ""
      );
    }, "Paste the Neon connection string: postgresql://user:password@….neon.tech/dbname"),
});

const supabaseSchema = z.object({
  url: z
    .string()
    .trim()
    .transform((value) => value.replace(/\/+$/, ""))
    .refine(
      (value) => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(value),
      "The project URL looks like https://yourproject.supabase.co"
    ),
  anonKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{20,}$/, "Paste the anon or publishable key")
    .refine(
      (value) => !isSupabaseSecretKey(value),
      "That is a secret (service role) key. Use the anon or publishable key."
    ),
});

const token = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]+$/, "Unexpected characters in value");

const firebaseSchema = z.object({
  apiKey: token,
  authDomain: token,
  projectId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Invalid Firebase project ID"),
  appId: token,
});

export type DatabaseConnectionConfig =
  | ({ provider: "neon" } & z.infer<typeof neonSchema>)
  | ({ provider: "supabase" } & z.infer<typeof supabaseSchema>)
  | ({ provider: "firebase" } & z.infer<typeof firebaseSchema>);

export type ParsedConnection =
  | { ok: true; config: DatabaseConnectionConfig }
  | { ok: false; error: string };

/** Accepts the `firebaseConfig = { … }` snippet from the Firebase console. */
export function extractFirebaseConfig(snippet: string): Record<string, string> {
  const pairs = snippet.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']*)["']/g);
  return Object.fromEntries(Array.from(pairs, (match) => [match[1] ?? "", match[2] ?? ""]));
}

export function parseDatabaseConnection(provider: unknown, fields: unknown): ParsedConnection {
  const record = (fields ?? {}) as Record<string, unknown>;
  const fail = (error: z.ZodError): ParsedConnection => ({
    ok: false,
    error: error.issues[0]?.message ?? "Invalid connection details",
  });

  if (provider === "neon") {
    const parsed = neonSchema.safeParse(record);
    return parsed.success ? { ok: true, config: { provider, ...parsed.data } } : fail(parsed.error);
  }
  if (provider === "supabase") {
    const parsed = supabaseSchema.safeParse(record);
    return parsed.success ? { ok: true, config: { provider, ...parsed.data } } : fail(parsed.error);
  }
  if (provider === "firebase") {
    const source =
      typeof record.snippet === "string" ? extractFirebaseConfig(record.snippet) : record;
    const parsed = firebaseSchema.safeParse(source);
    return parsed.success
      ? { ok: true, config: { provider, ...parsed.data } }
      : { ok: false, error: "Paste the whole firebaseConfig object from your Firebase web app" };
  }
  return { ok: false, error: "Unknown database provider" };
}

/** Environment variables the app receives. Only `VITE_` names reach browser code. */
export function toAppEnv(config: DatabaseConnectionConfig): Record<string, string> {
  switch (config.provider) {
    case "neon":
      return { DATABASE_URL: config.connectionString };
    case "supabase":
      return { VITE_SUPABASE_URL: config.url, VITE_SUPABASE_ANON_KEY: config.anonKey };
    case "firebase":
      return {
        VITE_FIREBASE_API_KEY: config.apiKey,
        VITE_FIREBASE_AUTH_DOMAIN: config.authDomain,
        VITE_FIREBASE_PROJECT_ID: config.projectId,
        VITE_FIREBASE_APP_ID: config.appId,
      };
  }
}

/** A label that identifies the connection without exposing a secret. */
export function describeConnection(config: DatabaseConnectionConfig): string {
  switch (config.provider) {
    case "neon": {
      const url = new URL(config.connectionString);
      return `${url.hostname}${url.pathname}`;
    }
    case "supabase":
      return new URL(config.url).hostname;
    case "firebase":
      return config.projectId;
  }
}

const PROVIDER_RULES: Record<DatabaseProvider, string> = {
  neon: `- All data access happens in server functions under api/ (for example api/todos.ts). Each file is a Vercel Node.js function: \`export default async function handler(req, res)\`, reading \`req.method\`, \`req.query\`, \`req.body\` and answering with \`res.status(code).json(data)\`. Put shared server code in api/_db.ts.
- Use \`import { neon } from "@neondatabase/serverless"\` (add "@neondatabase/serverless": "^1.0.0" to package.json) with \`neon(process.env.DATABASE_URL)\` and tagged template queries, so values are always parameterized.
- Create tables with CREATE TABLE IF NOT EXISTS inside the functions before first use.
- The project is an ES module: import shared server code with the extension (\`import { sql } from "./_db.js"\`). Use flat file names and query parameters, never [id] folders.
- The app has no login unless it builds one, so every function is public. Never add an endpoint that returns other people's emails or personal data, or that deletes or edits records any visitor should not control.
- Browser code calls these functions with fetch("/api/..."). It must never import the Neon driver, read DATABASE_URL, or send SQL. Never write an endpoint that accepts SQL, table names or column names from the request. Validate every input.`,
  supabase: `- Use \`@supabase/supabase-js\` (add "@supabase/supabase-js": "^2.0.0" to package.json). Create one client in src/lib/supabase.ts from import.meta.env.VITE_SUPABASE_URL and import.meta.env.VITE_SUPABASE_ANON_KEY.
- Write supabase/schema.sql with every table (CREATE TABLE IF NOT EXISTS), ENABLE ROW LEVEL SECURITY and the narrowest policies the app needs. The user runs it in the Supabase SQL editor.
- Show a clear error in the UI when a table does not exist yet.`,
  firebase: `- Use Cloud Firestore through the \`firebase\` package (add "firebase": "^11.0.0" to package.json). Initialize once in src/lib/firebase.ts from import.meta.env.VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID.
- Write firestore.rules with the narrowest rules the app needs. The user publishes it in the Firebase console.
- Show a clear error in the UI when Firestore denies a request.`,
};

/** Added to the system prompt so later turns keep using the connected database. */
export function connectedDatabaseInstructions(provider: DatabaseProvider): string {
  return `# Connected database: ${DATABASE_PROVIDER_LABELS[provider]}
The user connected a real ${DATABASE_PROVIDER_LABELS[provider]} database. This replaces every "Data persistence (PGlite PostgreSQL)" rule above: do not store app data in PGlite or localStorage. Keep the spark-db-bridge import in src/main.tsx.
${PROVIDER_RULES[provider]}
- Environment variables are already set by sparkweb. Never hardcode credentials and never write .env files.`;
}

export function buildRewirePrompt(provider: DatabaseProvider): string {
  return `Connect this app to my ${DATABASE_PROVIDER_LABELS[provider]} database. Move all of the app's data reading and writing from the in-browser database to ${DATABASE_PROVIDER_LABELS[provider]}, keep every existing feature working, and add loading and error states.`;
}
