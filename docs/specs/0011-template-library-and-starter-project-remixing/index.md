# 0011. Template library and starter project remixing

**Date**: 2026-11-28
**Status**: In Progress

## Summary

This specification defines a curated starter template library, isolated live previews, and one click project remixing in sparkweb. Visitors can browse starter applications on a public gallery page or inside the builder workspace, test interactive previews immediately through pre built static bundles (or launch a live WebContainer sandbox), and duplicate any template into an independent editable project with a seeded starter chat message. Reusing the existing snapshot model, publishing artifact store, and isolated origin routing gives creators fast time to value without exposing private projects or requiring manual setup.

## Requirements

**User stories**:
- As a visitor or creator, I want to browse and search curated starter templates by category so that I can find a working starting point for my application archetype.
- As a visitor, I want to interact with a fast live preview of any template (and optionally inspect it in a full sandbox) before remixing so that I can verify its layout and behavior first.
- As a creator, I want to duplicate any template into my workspace with one click and receive a seeded starter chat context so that I can customize the app immediately by prompt or visual editing.
- As a creator, I want each remixed app to open on its own project route with a top bar project switcher and a Blank Starter option so that I can manage multiple independent applications.

**Acceptance criteria**:
- **AC-1**: Database schema migration in `packages/db` adds `template_profiles` (1 to 1 with `projects` via unique `projectId` cascading delete, carrying `category`, `tags`, `starterPrompt`, `previewArtifactKey`, `previewStatus`, `remixCount`, `featuredOrder`, `isPublished`, and `sourceChecksum`), adds `"remix"` to `snapshotTriggerEnum` on `snapshots` (plus matching `SnapshotTrigger` union updates in `packages/shared` and label/filter support in `VersionHistoryDrawer`), and ensures `projects.forkedFromProjectId` preserves user projects (`onDelete: "set null"`) if a source template is later removed.
- **AC-2**: `packages/sandbox` defines four curated starter templates in `packages/sandbox/src/templates/` (`saas-landing`, `admin-dashboard`, `booking-system`, and `internal-crm`) exported alongside `STARTER_TEMPLATE_FILES` with typed metadata (`slug`, `name`, `description`, `category`, `tags`, `starterPrompt`, `featuredOrder`, `files`, and deterministic `sourceChecksum`), where data backed templates (`booking-system` and `internal-crm`) use ephemeral `new PGlite()` with the same `src/lib/db.ts` (`getDb`, `getRawDb`, `replaySeedIfPresent`), `src/spark-db-bridge.ts`, `src/spark-inspector-client.ts`, and `plugins/spark-inspector.js` layout as `STARTER_TEMPLATE_FILES` so production stripping, Database Viewer, and Visual Canvas Inspector all work.
- **AC-3**: Idempotent seed synchronization (`syncCuratedTemplates(db, templates)` in `@spark/db` receiving definitions by dependency injection) ensures `TEMPLATE_CURATOR_USER`, upserts each curated template as a `projects` row (`isTemplate = true`) and matching `template_profiles` row via `onConflictDoUpdate` keyed by `slug`, creates a `main` branch and initial snapshot only when `sourceChecksum` changes (resetting `previewStatus` to `"pending"` and clearing `previewArtifactKey` to `null` when files update), memoizes checksum sync per server process with a single flight lock, and runs both lazily on first catalog read and via `pnpm db:seed-templates`.
- **AC-4**: Public catalog endpoints `GET /api/templates` (supporting `category`, keyword `q` across title, description, and tags, `limit` default `24` max `50`, and `offset` default `0`, returning `400` on invalid params, sorted by `featuredOrder ASC, createdAt ASC`, without `files` blobs) and `GET /api/templates/[slug]` (returning `TemplateDetailDto` plus optional `files` payload only when `?includeFiles=true`) strictly filter to `projects.isTemplate = true AND template_profiles.isPublished = true`, never returning private user projects, `api_keys`, `prompt_threads`, or `project_queries`.
- **AC-5**: Isolated template live previews run on the dedicated `tpl-<slug>` subdomain origin (`tpl-<slug>.localhost` in local dev, `tpl-<slug>.<PLATFORM_DOMAIN>` in production; `validateSubdomain` in `@spark/db` rejects `^tpl-` on custom user subdomains, and `apps/web/src/proxy.ts` matches `tpl-` before `/live/`), rewriting to `/preview/templates/[slug]/[[...path]]`, serving `prepareProductionFiles` + `runIsolatedViteBuild` bundles from `ArtifactStore` under `templates/<slug>/<sourceChecksum>/` with `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: cross-origin`, `Cache-Control: no-cache` on `index.html` (`immutable` on `assets/*`), `Content-Security-Policy: frame-ancestors 'self' <builderOrigin>`, and no `X-Frame-Options: SAMEORIGIN`, while `POST /api/templates/[slug]/preview-build` triggers single flight on demand build keyed by `${slug}:${sourceChecksum}` and guarded by `sourceChecksum` match on DB update.
- **AC-6**: Authenticated project and remix endpoints (`POST /api/templates/[slug]/remix`, `GET /api/projects`, `POST /api/projects`, and `GET /api/projects/[id]`) enforce `getCurrentUser(req)` (`401` when unauthenticated, rejecting `TEMPLATE_CURATOR_USER.id` and invalid UUID headers) and strict `userId` ownership with `isTemplate = false` enforcement (`403`/`404` for other users or template projects). `POST /api/templates/[slug]/remix` returns `201` with `{ project, redirectUrl: "/projects/<id>" }` from a single database transaction creating a `projects` row named `"<Template Name> (Remix)"` with retry safe unique slug deduplication and `forkedFromProjectId`, a `main` branch, an initial `"remix"` snapshot copying the template's `files` (falling back to `STARTER_TEMPLATE_FILES` if empty), one `prompt_threads` row with a seeded assistant `prompt_messages` row introducing the template and `starterPrompt`, and an atomic increment of `template_profiles.remixCount`. `POST /api/projects` returns `201` with `{ project, redirectUrl: "/projects/<id>" }`, defaulting omitted `name` to `"Untitled Project"` and initializing a `main` branch, an initial `"manual"` snapshot from `STARTER_TEMPLATE_FILES`, and an empty `prompt_threads` row.
- **AC-7**: `POST /api/templates/[slug]/remix` and `POST /api/projects` guard against accidental duplicate creations and abuse via client side pending disable, optional `Idempotency-Key` header deduplication (`400` on empty/oversized keys over 128 chars; `globalThis` in flight Promise map keyed by `(userId, route, slug, idempotencyKey)` with `60s` TTL deleting rejected promises), and a shared per user sliding window rate limit (`10` creations per `60s`, skipping idempotent cache hits, returning `429` with `Retry-After`).
- **AC-8**: The public `/templates` gallery page (`dynamic = "force-dynamic"`, SSR initial catalog with SEO metadata, `COOP: same-origin` + `COEP: credentialless` headers in `next.config.ts`, category filter chips, keyword search, remix counters, and a Blank Starter card calling `POST /api/projects` and redirecting to `/projects/[id]`) opens a keyboard accessible `TemplatePreviewModal` checking `previewStatus` before mounting the `tpl-<slug>` static iframe (`sandbox="allow-scripts allow-same-origin allow-forms"`), supports `Launch Live Sandbox` (`?includeFiles=true` into `/sandbox/runner` with `allow="cross-origin-isolated"`), and renders a fallback banner (`Build Preview Now` calling `POST /api/templates/[slug]/preview-build` plus `Launch Live Sandbox`) whenever `previewStatus !== "ready"` or missing `ArtifactStore` HTML posts an error to parent.
- **AC-9**: Builder routing adds `/projects/[id]` sharing `<BuilderWorkspace key={projectId} projectId={projectId} />` with `/` (which preserves and ensures `DEMO_PROJECT_ID`), updates the top bar with a `ProjectSwitcher` dropdown (listing `GET /api/projects` sorted `updatedAt DESC`, `New Blank Project`, and `Browse Templates`), displays a subtle `"Remixed from <Template Name>"` badge when `forkedFromProjectId` resolves, adds `starterPrompt` as the first quick suggestion chip in `ChatPanel`, and renders a compact starter strip in the empty builder state (zero user prompts and no `"generation"` snapshot) where choosing a template calls `POST /api/templates/[slug]/remix` and navigates to `/projects/[id]`.

## Decision

**Chosen option**: Option 1: Database backed `template_profiles` catalog with isolated `ArtifactStore` static previews, on demand WebContainer sandbox toggle, and transactional snapshot remixing.

We store curated template metadata in a dedicated `template_profiles` table linked 1 to 1 with `projects` (`isTemplate = true`), reuse `ArtifactStore` and `runIsolatedViteBuild` to serve instant isolated previews on `tpl-<slug>` subdomains, and duplicate templates atomically into `/projects/[id]` workspaces with seeded chat context.

**Implementation skills**: `drizzle-orm-patterns` (`giuseppe-trisciuoglio/developer-kit`, `.agents/skills/drizzle-orm-patterns/`) · `pglite` (`oakoss/agent-skills`, `.agents/skills/pglite/`) · `next-dev-loop` (`vercel/next.js`, `.agents/skills/next-dev-loop/`) · `playwright-test-generator` (`voidmatcha/e2e-skills`, `.agents/skills/playwright-test-generator/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
- `template_profiles` (`packages/db/src/schema/template-profiles.ts`):
  - `id`: `uuid` PK (`defaultRandom()`)
  - `projectId`: `uuid` unique FK to `projects.id` (`onDelete: "cascade"`), not null
  - `category`: `text` (`"landing" | "dashboard" | "booking" | "internal_tool"`), not null
  - `tags`: `jsonb` (`string[]`), default `[]`, not null
  - `starterPrompt`: `text`, not null
  - `previewArtifactKey`: `text`, nullable
  - `previewStatus`: `text` (`"pending" | "ready" | "failed"`), default `"pending"`, not null
  - `remixCount`: `integer`, default `0`, not null
  - `featuredOrder`: `integer`, default `0`, not null
  - `isPublished`: `boolean`, default `true`, not null
  - `sourceChecksum`: `text`, not null
  - `createdAt`: `timestamp` (`defaultNow()`), not null
  - `updatedAt`: `timestamp` (`defaultNow()`), not null
  - Indexes: `(isPublished, featuredOrder)` composite index and `category` index
- `snapshots` (`packages/db/src/schema/snapshots.ts` extension):
  - Extend `snapshotTriggerEnum` to `["generation", "canvas", "repair", "manual", "rollback", "remix"]`
- `projects`, `project_branches`, `prompt_threads`, `prompt_messages` (existing):
  - Reuse `projects.isTemplate`, `projects.forkedFromProjectId` (`onDelete: "set null"`), `projects.currentSnapshotId`, and `projects.activeBranchId`
  - System curator user constant `TEMPLATE_CURATOR_USER` (`00000000-0000-0000-0000-000000000002`, `templates@sparkweb.local`) owns curated template `projects` rows so `DEMO_USER` workspace lists stay uncluttered

**Shared DTO contracts (`packages/shared/src/templates.ts`)**:
- `TemplateSummaryDto`: `{ id: string (projects.id), slug: string, name: string, description: string | null, category: TemplateCategory, tags: string[], remixCount: number, featuredOrder: number, previewStatus: TemplatePreviewStatus, previewUrl: string }`
- `TemplateDetailDto`: extends `TemplateSummaryDto` with `{ starterPrompt: string, sourceChecksum: string, fileCount: number, updatedAt: string }`
- `ProjectSummaryDto`: `{ id: string, name: string, slug: string, description: string | null, forkedFromProjectId: string | null, updatedAt: string }`
- `RemixTemplateResponse`: `{ project: ProjectSummaryDto, redirectUrl: string }`

**State transitions**:
- Template preview bundle (`template_profiles.previewStatus`):
  - `pending` (on initial seed or `sourceChecksum` change) -> `ready` (Vite build succeeds and uploads to `ArtifactStore` under `templates/<slug>/<sourceChecksum>/`, `previewArtifactKey` set when `sourceChecksum` matches) | `failed` (build errors logged; subsequent `POST /api/templates/[slug]/preview-build` retries via single flight lock)

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/templates` | GET | `category?: string`, `q?: string`, `limit?: number (24, max 50)`, `offset?: number (0)` | `{ templates: TemplateSummaryDto[], total: number, limit: number, offset: number }` | Public (`isTemplate && isPublished`) | `400` invalid query params |
| `/api/templates/[slug]` | GET | `slug: string`, `includeFiles?: "true" \| "false"` | `{ template: TemplateDetailDto, files?: SnapshotFilesMap }` | Public (`isTemplate && isPublished`) | `404` template not found or unpublished |
| `/api/templates/[slug]/preview-build` | POST | `slug: string` | `{ previewStatus: TemplatePreviewStatus, previewUrl: string, errorMessage?: string }` | Public (`isTemplate && isPublished`) | `404` template not found, `500` build error |
| `/api/templates/[slug]/remix` | POST | `slug: string`, header `Idempotency-Key?: string` | `201` `{ project: ProjectSummaryDto, redirectUrl: "/projects/<id>" }` | Authenticated (`getCurrentUser`) | `400` invalid key, `401` unauthorized, `404` template missing, `429` rate limit |
| `/api/projects` | GET | `limit?: number (24, max 50)`, `offset?: number (0)` | `{ projects: ProjectSummaryDto[], total: number, limit: number, offset: number }` | Authenticated (`getCurrentUser`) | `400` invalid query params, `401` unauthorized |
| `/api/projects` | POST | `name?: string`, `description?: string`, header `Idempotency-Key?: string` | `201` `{ project: ProjectSummaryDto, redirectUrl: "/projects/<id>" }` | Authenticated (`getCurrentUser`) | `400` invalid body or key, `401` unauthorized, `429` rate limit |
| `/api/projects/[id]` | GET | `id: uuid` | `{ project, currentSnapshot, activeBranchId, defaultThreadId: string \| null, forkedFromTemplate: { id, name, slug } \| null }` | Authenticated owner (`userId === user.id && !isTemplate`) | `400` invalid UUID, `401` unauthorized, `403` forbidden, `404` not found |
| `/preview/templates/[slug]/[[...path]]` | GET | `slug: string`, `path?: string[]`, `Host: tpl-<slug>.*` | Static HTML, JS, CSS, or SPA `index.html` fallback | Public (`isTemplate && isPublished`, isolated origin) | `307` redirect to isolated origin if hit on builder host, `404` missing |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Seed curated template | Owner `userId` for template rows | Deterministic `TEMPLATE_CURATOR_USER.id` (`00000000-0000-0000-0000-000000000002`), ensured by `ensureTemplateCuratorUser` |
| List or detail templates | `previewUrl` for iframe preview | Derived from `projects.slug` plus request host / `x-forwarded-host` / `PLATFORM_DOMAIN`, normalizing `127.0.0.1:<port>` to `http://tpl-<slug>.localhost:<port>` |
| Serve isolated preview | `<builderOrigin>` for `CSP frame-ancestors` | `process.env.NEXT_PUBLIC_APP_URL` when set, else parent domain stripped of `tpl-<slug>.` with `x-forwarded-proto` (or `http` on `localhost`, `https` otherwise) |
| List templates | `remixCount` badge | `template_profiles.remixCount` column, incremented atomically in remix transaction |
| Remix template | New project `name`, `slug`, and `redirectUrl` | `name` derived as `"<Template Name> (Remix)"`; `slug` generated by `slugify` with retry safe hex suffix; `redirectUrl` formatted as `"/projects/" + project.id` |
| Remix template | Initial snapshot and seeded chat message | Copied from template's `currentSnapshot.files` (`STARTER_TEMPLATE_FILES` fallback) with `message: "Remixed from <Template Name>"`; assistant `prompt_messages` entry formatted as `"Remixed from <Template Name>. <Description>\n\nTry asking: \"<starterPrompt>\""` |
| Create blank project | Default `name` and initial files | `name` defaults to `"Untitled Project"` when omitted; initial `"manual"` snapshot copies `STARTER_TEMPLATE_FILES` with empty `prompt_threads` row |
| Open `/projects/[id]` | `"Remixed from <Name>"` badge and starter chip | Left join on `projects.forkedFromProjectId` (`{ id, name, slug } \| null`) and `template_profiles.starterPrompt` surfaced as first `ChatPanel` quick prompt chip |
| Preview fallback | Static bundle build on demand | `POST /api/templates/[slug]/preview-build` running single flight `runIsolatedViteBuild(prepareProductionFiles(files))` stored under `templates/<slug>/<sourceChecksum>/` |

**Key invariants**:
- Every curated template row has `projects.isTemplate = true` and a matching `template_profiles` row; `GET /api/projects` and `GET /api/projects/[id]` strictly filter to `isTemplate = false`.
- `getCurrentUser(req)` rejects `TEMPLATE_CURATOR_USER.id` and invalid UUID `x-user-id` headers so no caller can impersonate the template curator.
- `validateSubdomain` rejects `^tpl-` so user custom subdomains can never collide with `tpl-<slug>` template preview origins.
- Public catalog queries (`GET /api/templates`, `GET /api/templates/[slug]`, and `/preview/templates/[slug]`) always predicate on `projects.isTemplate = true AND template_profiles.isPublished = true`.
- Remixing never mutates the source template's `projects`, `snapshots`, or `prompt_threads` rows; the only mutation on the template side is `remixCount = remixCount + 1` inside the clone transaction.
- `ArtifactStore` keys include `<sourceChecksum>` (`templates/<slug>/<sourceChecksum>/`), and preview DB updates predicate on `sourceChecksum = expectedChecksum`.

**Security model**:
- Public read paths expose only curated, published templates (`isTemplate = true && isPublished = true`) and never join `users.email`, `api_keys`, `prompt_threads`, or `project_queries`.
- Private workspace endpoints (`GET /api/projects`, `POST /api/projects`, `GET /api/projects/[id]`, `POST /api/templates/[slug]/remix`) require `getCurrentUser(req)` and verify `project.userId === user.id && !project.isTemplate`.
- Template live previews serve on an isolated `tpl-<slug>` subdomain origin with `prepareProductionFiles` stripping builder scripts, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: cross-origin`, and `Content-Security-Policy: frame-ancestors 'self' <builderOrigin>` (no `X-Frame-Options`), while `/templates` carries `COOP: same-origin` and `COEP: credentialless` for `Launch Live Sandbox`.
- Mutation endpoints (`POST /api/templates/[slug]/remix`, `POST /api/projects`) share a sliding window rate limit (`10` creations per `60s` per `user.id`, excluding idempotent cache hits) and `globalThis` in flight `Idempotency-Key` deduplication.

**Configuration required**:
- No new required environment variables; reuses existing `PLATFORM_DOMAIN` (default `sparkapps.dev` / `localhost` in dev), optional `NEXT_PUBLIC_APP_URL` for explicit builder origin resolution, and `ARTIFACT_STORAGE_DRIVER` / S3 config from spec `0009`.

**Critical test scenarios**:
- Happy path (gallery, preview, remix, and workspace): Seeded templates appear on `/templates` and `GET /api/templates`, isolated preview serves compiled `index.html` on `tpl-<slug>.localhost`, clicking `Use Template` calls `POST /api/templates/[slug]/remix` (`201`), increments `remixCount`, creates a new project with `main` branch + `"remix"` snapshot + seeded chat message, and redirects to `/projects/[id]` where the app renders and accepts follow up prompts; verifies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-8**, **AC-9**.
- Failure case (missing artifact fallback and duplicate clicks): Previewing a template whose `previewStatus` is `"pending"` renders the fallback banner (`Build Preview Now` + `Launch Live Sandbox`) without a 404, concurrent `POST /api/templates/[slug]/remix` calls with the same `Idempotency-Key` share one in flight Promise and increment `remixCount` once, concurrent remixes without keys retry slug collisions cleanly without `23505` errors, and exceeding `10` requests in `60s` returns `429`; verifies **AC-5**, **AC-6**, **AC-7**, **AC-8**.
- Auth and isolation: `GET /api/templates` never returns private user projects or unpublished drafts (`isPublished = false`), `getCurrentUser` rejects `TEMPLATE_CURATOR_USER.id` headers, `validateSubdomain` rejects `tpl-saas-landing`, `GET /api/projects/[id]` returns `403` for other users and `404` for templates, and direct hits to `/preview/templates/[slug]` on the builder root host redirect (`307`) to `tpl-<slug>`; verifies **AC-4**, **AC-5**, **AC-6**.

## Build plan

Ordered in vertical Tracer Bullet slices across `packages/shared`, `packages/db`, `packages/sandbox`, and `apps/web`:

1. **Shared template DTOs and snapshot trigger contracts (`packages/shared`)**: Define `TemplateCategory`, `TemplatePreviewStatus`, `TemplateSummaryDto`, `TemplateDetailDto`, `ProjectSummaryDto`, `RemixTemplateResponse`, and query validation schemas in `packages/shared/src/templates.ts`, and add `"remix"` to `SnapshotTrigger` in `packages/shared/src/index.ts`, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-6**.
2. **Database schema, Drizzle migration, and transactional template queries (`packages/db`)**: Add `template_profiles` table, extend `snapshotTriggerEnum` with `"remix"`, reject `^tpl-` inside `validateSubdomain`, generate Drizzle migration, implement `ensureTemplateCuratorUser`, dependency injected `syncCuratedTemplates`, `listPublishedTemplates`, `getPublishedTemplateBySlug`, `remixTemplateToProject`, `listUserProjects`, retry safe `createProject` slug collision handling, and `getProjectWithCurrentSnapshot` `forkedFromTemplate` metadata, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**.
3. **Curated starter template pack (`packages/sandbox`)**: Author the four curated starter templates (`saas-landing`, `admin-dashboard`, `booking-system`, `internal-crm`) using ephemeral `new PGlite()` and `STARTER_TEMPLATE_FILES` bridge/inspector layout where data backed, deterministic `sourceChecksum` hashing, and unit tests ensuring valid Vite + Tailwind + inspector compatibility, satisfies **AC-2**.
4. **Template preview artifact builder, `next.config.ts` headers, `proxy.ts` subdomain rewrite, and preview route (`apps/web`)**: Add single flight `ensureTemplatePreviewBundle` keyed by `${slug}:${sourceChecksum}`, add `COOP`/`COEP` headers for `/templates` in `next.config.ts`, match `tpl-` before `/live/` in `apps/web/src/proxy.ts`, implement `/preview/templates/[slug]/[[...path]]` with `CORP` and dynamic `<builderOrigin>` `CSP frame-ancestors` headers, and wire `pnpm db:seed-templates`, satisfies **AC-3**, **AC-5**, **AC-8**.
5. **Public catalog, preview build, remix, and project REST API routes (`apps/web`)**: Harden `getCurrentUser` against `TEMPLATE_CURATOR_USER.id` and invalid UUIDs, implement `GET /api/templates`, `GET /api/templates/[slug]`, `POST /api/templates/[slug]/preview-build`, `POST /api/templates/[slug]/remix`, `GET /api/projects`, `POST /api/projects`, and `GET /api/projects/[id]` with `globalThis` `Idempotency-Key` deduplication and shared sliding window rate limiting, satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**.
6. **Public `/templates` gallery UI and interactive preview modal (`apps/web`)**: Build `/templates` SSR page (`force-dynamic`) with SEO metadata, `TemplateGallery` (category filters, keyword search, Blank Starter card), and `TemplatePreviewModal` (checking `previewStatus` for fallback banner + `Build Preview Now`, isolated static iframe default, `Launch Live Sandbox` toggle via `/sandbox/runner`, and `Use Template` remix redirect), satisfies **AC-8**.
7. **Multi project `/projects/[id]` workspace, Project Switcher, and empty builder starter strip (`apps/web`)**: Extract `<BuilderWorkspace key={projectId} projectId={projectId} />` shared between `/` (ensuring `DEMO_PROJECT_ID`) and `/projects/[id]`, add top bar `ProjectSwitcher` dropdown, `"Remixed from"` attribution badge, `"remix"` badge/filter in `VersionHistoryDrawer`, `starterPrompt` quick chip in `ChatPanel`, and compact starter strip in the empty builder state, satisfies **AC-1**, **AC-9**.

## Consequences

**Positive**:
- Visitors evaluate real interactive starter apps in under a second via pre built static bundles without paying WebContainer boot latency upfront.
- Reusing `projects`, `snapshots`, `ArtifactStore`, and `runIsolatedViteBuild` avoids introducing separate storage infrastructure or a parallel execution engine.
- Every remixed app becomes an independent project with a seeded assistant prompt, ready for immediate chat generation, visual canvas inspection, version branching, and one click publishing.

**Negative / tradeoffs**:
- Pre built template previews require a Vite build step on first access or seed run when `sourceChecksum` changes, adding a brief build delay for the first viewer if artifacts were not pre warmed.
- In memory `Idempotency-Key` caching and rate limiting protect a single server instance well, though multi instance horizontal scaling later will require moving those counters to Redis or PostgreSQL.
- Maintaining four full curated React + Tailwind + PGlite templates inside `packages/sandbox` increases package size and requires keeping their dependencies aligned with `STARTER_TEMPLATE_FILES`.

**Neutral**:
- Existing root `/` builder behavior (`DEMO_PROJECT_ID`) stays intact so all current tests and single workspace workflows continue passing alongside `/projects/[id]`.
- Future community published templates can extend `template_profiles` with moderation and author attribution columns without altering core fork or preview contracts.
