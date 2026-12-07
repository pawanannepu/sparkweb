import { z } from "zod";

/**
 * Database connection settings, resolved from the environment by a pure function so they
 * can be validated at startup and unit-tested. Works with any Postgres; Neon is detected
 * from its hostname and gets the settings its serverless computes and pooler need.
 */

export const LOCAL_DEFAULT_DATABASE_URL = "postgres://postgres:postgres@localhost:5432/sparkweb";

const postgresUrl = z
  .string()
  .trim()
  .refine((value) => /^postgres(ql)?:\/\//i.test(value), {
    message: "must start with postgres:// or postgresql://",
  })
  .refine(
    (value) => {
      try {
        return new URL(value).hostname.length > 0;
      } catch {
        return false;
      }
    },
    { message: "is not a valid connection URL" }
  );

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  postgresUrl.optional()
);

const optionalPositiveInt = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().int().positive().max(200).optional()
);

export const DatabaseEnvSchema = z.object({
  DATABASE_URL: optionalUrl,
  /** Direct (non-pooled) URL used for migrations. Neon's Vercel integration sets this name. */
  DATABASE_URL_UNPOOLED: optionalUrl,
  /** Max connections this process keeps open. */
  DATABASE_POOL_MAX: optionalPositiveInt,
  NODE_ENV: z.string().optional(),
});

export type DatabaseEnv = z.infer<typeof DatabaseEnvSchema>;

export type DatabaseProvider = "neon" | "postgres";

export interface DatabaseConfig {
  /** URL the app uses for queries (pooled when available), cleaned for postgres.js. */
  url: string;
  /** Direct URL for migrations and session-level work (advisory locks). */
  migrationUrl: string;
  provider: DatabaseProvider;
  pooled: boolean;
  /** True when no DATABASE_URL was set and the local development default is in use. */
  usingLocalDefault: boolean;
  options: {
    max: number;
    prepare: boolean;
    idle_timeout: number | undefined;
    connect_timeout: number;
    max_lifetime: number | undefined;
  };
}

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

/**
 * Query parameters libpq understands but postgres.js forwards to the server as startup
 * settings, which Postgres rejects ("unrecognized configuration parameter"). Neon's
 * console adds `channel_binding=require` to every connection string it shows.
 */
const LIBPQ_ONLY_PARAMS = ["channel_binding", "sslcert", "sslkey", "sslcrl", "gssencmode"];

export function isNeonHost(hostname: string): boolean {
  return /\.neon\.(tech|build)$/i.test(hostname);
}

export function isPooledHost(hostname: string): boolean {
  return /-pooler\./i.test(hostname);
}

/** Removes libpq-only query parameters so postgres.js can use the URL as-is. */
export function sanitizeConnectionUrl(raw: string): string {
  const url = new URL(raw);
  for (const param of LIBPQ_ONLY_PARAMS) url.searchParams.delete(param);
  return url.toString();
}

/** Adds `sslmode=require` unless the URL already chooses an SSL mode. */
export function withRequiredSsl(raw: string): string {
  const url = new URL(raw);
  if (!url.searchParams.has("sslmode") && !url.searchParams.has("ssl")) {
    url.searchParams.set("sslmode", "require");
  }
  return url.toString();
}

/** Turns a Neon pooled URL into the direct URL for the same compute. */
export function toDirectNeonUrl(raw: string): string {
  const url = new URL(raw);
  url.hostname = url.hostname.replace(/-pooler\./i, ".");
  return url.toString();
}

/** Formats Zod issues without echoing values, since URLs carry passwords. */
function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ");
}

export function resolveDatabaseConfig(rawEnv: Record<string, string | undefined>): DatabaseConfig {
  const parsed = DatabaseEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    throw new DatabaseConfigError(`Invalid database environment: ${formatIssues(parsed.error)}`);
  }
  const env = parsed.data;
  const usingLocalDefault = !env.DATABASE_URL;
  const rawPrimary = sanitizeConnectionUrl(env.DATABASE_URL ?? LOCAL_DEFAULT_DATABASE_URL);
  const host = new URL(rawPrimary).hostname;
  const provider: DatabaseProvider = isNeonHost(host) ? "neon" : "postgres";
  const isNeon = provider === "neon";
  const pooled = isPooledHost(host);
  // Neon only accepts TLS; an explicit sslmode in the URL is always respected.
  const finish = (url: string) => (isNeon ? withRequiredSsl(url) : url);

  const primary = finish(rawPrimary);
  const migrationUrl = finish(
    env.DATABASE_URL_UNPOOLED
      ? sanitizeConnectionUrl(env.DATABASE_URL_UNPOOLED)
      : isNeon && pooled
        ? toDirectNeonUrl(rawPrimary)
        : rawPrimary
  );

  return {
    url: primary,
    migrationUrl,
    provider,
    pooled,
    usingLocalDefault,
    options: {
      max: env.DATABASE_POOL_MAX ?? 10,
      // PgBouncer in transaction mode can hand a later query to a backend that never saw
      // the named statement; unnamed statements are always safe.
      prepare: !pooled,
      // Close idle sockets before Neon scales the compute to zero (5 min on Free) and kills them.
      idle_timeout: isNeon ? 20 : undefined,
      // A suspended Neon compute takes a moment to wake.
      connect_timeout: isNeon ? 15 : 30,
      max_lifetime: isNeon ? 60 * 30 : undefined,
    },
  };
}

/** Describes the target without credentials, for logs. */
export function describeDatabaseTarget(config: DatabaseConfig): string {
  const url = new URL(config.url);
  const where = `${url.hostname}${url.port ? `:${url.port}` : ""}${url.pathname}`;
  return `${config.provider}${config.pooled ? " (pooled)" : ""} at ${where}`;
}
