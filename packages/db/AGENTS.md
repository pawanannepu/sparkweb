# packages/db

## Overview

Database layer for sparkweb. Manages PostgreSQL database schemas, connection pooling, and migrations using Drizzle ORM.

## Key files

| File                          | Owns                                                           |
| ----------------------------- | -------------------------------------------------------------- |
| `src/index.ts`                | Entry point exporting client and schema definitions            |
| `src/client.ts`               | Singleton database connection using postgres.js and Drizzle    |
| `src/config.ts`               | Pure, Zod-validated `DATABASE_URL` resolution (Neon-aware)     |
| `src/auto-migrate.ts`         | Advisory-locked migrations run at server startup               |
| `src/storage-queries.ts`      | `stored_objects` (binary artifacts) and `host_routes` queries  |
| `scripts/db-status.ts`        | `pnpm db:status` connection and migration doctor               |
| `src/schema/index.ts`         | Relational table definitions and relations                     |
| `src/schema/design-inputs.ts` | `design_attachments` and `design_outlines` schema declarations |
| `src/multimodal-queries.ts`   | Extraction leases, outline lifecycle, and stale sweep queries  |
| `drizzle.config.ts`           | Configuration for Drizzle Kit schema generation and migrations |

## Commands

```bash
# Type check
pnpm --filter @spark/db check-types

# Generate migrations
pnpm --filter @spark/db db:generate

# Apply migrations
pnpm --filter @spark/db db:migrate

# Check the connection, latency and pending migrations (--migrate to apply)
pnpm db:status
```

## Conventions

- Connection pooling singleton via globalThis, in production too: dev reload and separate Next.js bundles both load `client.ts` more than once per process
- Neon: pooled URLs get `prepare: false`; migrations use the direct host (`-pooler` dropped); `channel_binding` is stripped because postgres.js would forward it as a startup parameter
- Tests that write `bytea` run with `// @vitest-environment node` (jsdom swaps `Uint8Array`)
- Pure schema declarations with exported TypeScript types
- Named exports only; no default exports

## Agent skills

- [drizzle-orm-patterns](.agents/skills/drizzle-orm-patterns/): `giuseppe-trisciuoglio/developer-kit`, Drizzle ORM conventions
  MCP servers: @modelcontextprotocol/server-postgres (recommended)

## Related specs

- [0001-stack-and-architecture](../../docs/specs/0001-stack-and-architecture/index.md)
- [0008-managed-database-viewer-and-client-data-tools](../../docs/specs/0008-managed-database-viewer-and-client-data-tools/index.md)
- [0010-multi-modal-generation](../../docs/specs/0010-multi-modal-generation/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
