# 0011. Template library and starter project remixing (Rationale)

## Context

sparkweb lets creators describe applications in plain words, edit them visually, inspect client side PGlite databases, and publish them to isolated origins. Until now, every new session started from one minimal `STARTER_TEMPLATE_FILES` counter and SQL note shell on a fixed `DEMO_PROJECT_ID` inside `apps/web/src/app/page.tsx`. Although `packages/db/src/schema/projects.ts` already declared `isTemplate` and `forkedFromProjectId` columns during the initial data model design (`0002-data-model`), no template catalog, preview pipeline, multi project routing, or remix flow existed on top of them.

Without a template gallery and starter remixing flow, new visitors cannot see concrete examples of what sparkweb builds without spending an LLM API key first, and creators starting common archetypes (landing pages, administrative dashboards, booking systems, internal tools) waste generation turns scaffolding boilerplate layouts. Meanwhile, adding multi project remixing must preserve strict isolation between public template demos and private user workspaces (API keys, prompt threads, database snippets, and unpublished apps), and fit cleanly into the existing PostgreSQL + Drizzle ORM, WebContainers, and `ArtifactStore` architecture.

## Options considered

### Option 1: Database backed `template_profiles` catalog with isolated `ArtifactStore` static previews and transactional remixing

Store curated starter source files in `packages/sandbox/src/templates/`, sync them idempotently via `sourceChecksum` into `projects` (`isTemplate = true`) plus a 1 to 1 `template_profiles` metadata table, serve instant isolated previews via `runIsolatedViteBuild` and `ArtifactStore` on `tpl-<slug>` subdomains (with an optional `Launch Live Sandbox` WebContainer toggle), and execute remixes transactionally into `/projects/[id]` workspaces with a seeded starter chat message.

**Pros**:
- Instant interactive previews without forcing visitors to wait 10 to 30 seconds for WebContainers `npm install` on every gallery click.
- Reuses existing `ArtifactStore`, `prepareProductionFiles`, `runIsolatedViteBuild`, and subdomain proxy isolation (`0009`), introducing zero new infrastructure services.
- Keeps regular user `projects` rows free of catalog specific columns while preserving `forkedFromProjectId` lineage and atomic `remixCount` updates.

**Cons**:
- Adds a new `template_profiles` table migration, seed sync logic, and multi project `/projects/[id]` routing refactor.
- First visitor preview after a template checksum update incurs a server side Vite build if artifacts were not pre warmed during deployment.

### Option 2: Code only static template registry with WebContainers only previews

Keep template files purely as TypeScript exports in `packages/sandbox`, render a static gallery from code constants without database tables, and boot WebContainers whenever a visitor clicks Preview or Remix.

**Pros**:
- Requires no database migration or seed synchronization logic.
- Always executes the live sandbox environment directly.

**Cons**:
- Loses dynamic `remixCount` tracking, persisted preview build status, and database backed search/filtering.
- Forces every visitor preview to wait for full WebContainer boot and dependency installation, hurting gallery time to value.

### Option 3: Full creator marketplace with community publishing and static screenshot thumbnails

Build both curated starters and creator submitted public templates upfront, storing screenshot thumbnails and multi version template releases while deferring live execution until after remixing.

**Pros**:
- Supports user generated template sharing from day one.
- Static images load cheaply on the gallery grid.

**Cons**:
- Doubles scope with moderation, publishing workflows, screenshot generation workers, and privacy scrubbing of prompt threads before the core curated library ships.
- Fails the goal of letting visitors run live interactive previews before remixing.

## Rationale

Option 1 best matches sparkweb's Tracer Bullet build approach and existing system boundaries. Reusing `ArtifactStore` and `runIsolatedViteBuild` from `0009-one-click-publishing-and-isolated-live-hosting` delivers immediate, interactive, origin isolated previews while keeping a single click escape hatch into `/sandbox/runner` for visitors who want to inspect live PGlite queries before remixing. Separating `template_profiles` from `projects` keeps the core projects table focused while using `isTemplate` and `forkedFromProjectId` exactly as anticipated in `0002-data-model`, and extracting `BuilderWorkspace` for `/projects/[id]` unlocks multi project navigation cleanly without breaking existing `/` tests.
