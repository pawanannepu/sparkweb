import postgres from "postgres";
import type { DatabaseConfig } from "./config";

/** Opens a postgres.js pool with the provider-specific settings from `config`. */
export function createPostgresClient(
  config: DatabaseConfig,
  overrides: postgres.Options<Record<string, postgres.PostgresType>> = {}
): postgres.Sql {
  return postgres(config.url, {
    ...config.options,
    connection: { application_name: "sparkweb" },
    ...overrides,
  });
}
