<div align="center">

<img src="apps/web/src/app/icon.svg" alt="sparkweb logo" width="72" height="72" />

# sparkweb

**Describe an app in plain words. Get a working full-stack application running live in your browser, then edit, verify, and publish it, while keeping all of the code.**

[![CI](https://github.com/pawanannepu/sparkweb/actions/workflows/ci.yml/badge.svg)](https://github.com/pawanannepu/sparkweb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)
![pnpm 10](https://img.shields.io/badge/pnpm-10-F69220?logo=pnpm&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

[Demo](#demo) · [Features](#features) · [Quick start](#quick-start) · [Architecture](#how-it-works) · [Self-hosting](docs/self-hosting.md) · [Roadmap](#roadmap)

</div>

---

## Demo

<div align="center">

<a href="docs/assets/sparkweb-final-demo.mp4">
  <img src="docs/assets/sparkweb-demo-preview.gif" alt="sparkweb demo: a prompt becomes a live weather app, followed by the visual inspector, self-healing, and the template gallery" width="100%" />
</a>

**▶ [Watch the full 5-minute demo](docs/assets/sparkweb-final-demo.mp4)**: one prompt builds *Skycast*, a live weather app with real forecast data, city search, and saved locations in Postgres.

</div>

## What is sparkweb?

sparkweb is an open-source AI application studio. You describe what you want, or drop in a screenshot or a reference URL. sparkweb plans the app, streams the React + PostgreSQL source code, and boots it in an in-browser [WebContainer](https://webcontainers.io), all within the chat window.

When the preview breaks, sparkweb reads the error and repairs it itself. Every step is an immutable snapshot you can diff, roll back, or branch from. When you're happy, one click publishes it to an isolated live URL. You bring your own AI provider keys, and the generated code is ordinary Vite + React source that belongs to you.

## Features

| | Capability | What it does |
|---|---|---|
| ⚡ | **Prompt to running app** | A two-stage planner and code generator streams files over SSE into a WebContainer running Vite and an in-browser [PGlite](https://pglite.dev) Postgres. The preview hot-reloads as each file lands. |
| 🖱️ | **Visual canvas inspector** | Click any element in the live preview to jump to its JSX, edit text inline, or adjust typography, spacing, colors and borders. Changes are written back to the source through an AST modifier (`recast` + `tailwind-merge`). |
| 🩺 | **Self-healing builds** | Compiler and runtime errors are parsed, fingerprinted and sent to a targeted repair pass. A loop detector caps automatic retries, and a snapshot is committed only after a health check passes. |
| 🕰️ | **Time-travel history** | Every generation and edit is a content-addressed snapshot (SHA-256 tree hash). Browse a timeline, compare side-by-side code diffs, inspect old versions read-only, roll back without losing history, or branch. |
| 🗄️ | **Managed database tools** | A built-in table browser (TanStack Table) with inline CRUD, a CodeMirror SQL console with schema autocomplete and destructive-query guards, saved snippets, and `seed.sql` export. |
| 🚀 | **One-click publishing** | Builds the current snapshot in isolation, strips builder-only scripts, and serves it from its own subdomain, with custom domains, DNS verification, rollback and unpublish. Drafts stay separate from what is live. |
| 🖼️ | **Multi-modal input** | Attach screenshots, sketches or design exports, or paste a website URL. sparkweb extracts the layout, palette and component structure into an editable outline before it builds. URL fetching is SSRF-guarded. |
| 🧩 | **Template library** | Browse curated starters, preview them live, and remix any of them into your workspace with one click. |
| 🔐 | **Bring your own keys** | Use OpenRouter, Anthropic, OpenAI or Google Gemini. Keys are encrypted at rest with AES-256-GCM and decrypted only on the server during generation. |

## How it works

```mermaid
flowchart LR
    U(["Prompt, image or URL"]) --> G

    subgraph Server["Next.js 16 server"]
        G["Planner + code generator<br/>AI SDK, bring your own key"]
        R["Repair route"]
        P["Publish runner<br/>isolated Vite build"]
    end

    subgraph Client["Browser"]
        W["WebContainer<br/>Vite + React + PGlite"]
        I["Inspector, DB tools,<br/>version history"]
    end

    G -->|"SSE file stream"| W
    W -->|"diagnostics"| R
    R -->|"targeted patches"| W
    I <-->|"postMessage bridge"| W
    G --> DB[("PostgreSQL<br/>snapshots, threads, keys")]
    R --> DB
    P --> S[("Artifact store<br/>Postgres, S3 or R2")]
    S --> E["Edge router<br/>live subdomains"]
```

The codebase is a Turborepo monorepo:

```text
sparkweb/
├── apps/web                 # Next.js 16 (App Router, React 19): studio UI + API routes
├── packages/db              # Drizzle ORM schema, migrations, typed queries
├── packages/sandbox         # WebContainer runner, bridge, starter templates
├── packages/shared          # Zod contracts and bridge message types
├── packages/edge-router     # Cloudflare Worker for routing published sites
├── packages/typescript-config
├── e2e/                     # Playwright end-to-end tests
└── docs/
    ├── specs/               # One design spec per feature (0001–0012)
    ├── scope/               # Living product scope and status
    └── self-hosting.md      # Production setup guide (Neon, storage, hosting)
```

## Quick start

### Prerequisites

- **Node.js 22+** and **pnpm 10** (`corepack enable` picks up the pinned version)
- **PostgreSQL 15+**: a local instance or a free [Neon](https://neon.com) database
- A browser that supports [WebContainers](https://webcontainers.io/guides/browser-support) (Chromium-based browsers work best)
- An API key from at least one AI provider: OpenRouter, Anthropic, OpenAI or Google Gemini

### 1. Install

```bash
git clone https://github.com/pawanannepu/sparkweb.git
cd sparkweb
pnpm install
```

### 2. Configure

```bash
cp apps/web/.env.example apps/web/.env.local
```

For local development, `DATABASE_URL` is the only required value:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/sparkweb
```

### 3. Run

```bash
pnpm db:status   # checks the connection and lists pending migrations
pnpm dev         # http://localhost:3000
```

Migrations run automatically on startup. If no OAuth provider is configured, the sign-in page offers a one-click **demo account**. Open **AI & Keys**, paste a provider key, and describe your first app.

## Configuration

All settings live in `apps/web/.env.local`. [`.env.example`](apps/web/.env.example) documents every option.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection string (pooled Neon URLs are handled automatically) |
| `AUTH_SECRET` | production | Signs sessions. Generate one with `openssl rand -hex 32` |
| `SPARK_ENCRYPTION_KEY` | production | Encrypts saved provider keys. **Never change it once keys are stored** |
| `GITHUB_CLIENT_ID` / `_SECRET` | optional | GitHub OAuth sign-in |
| `GOOGLE_CLIENT_ID` / `_SECRET` | optional | Google OAuth sign-in (configuring any OAuth provider disables demo sign-in) |
| `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | optional | Server-wide fallback keys, used when a user hasn't saved their own |
| `ARTIFACT_STORAGE_DRIVER` | optional | `database` (default), `s3` or `local`, for uploads and published bundles |
| `HOSTING_DRIVER` | optional | `database` (default), `cloudflare` or `local`, for live-site routing |
| `PLATFORM_DOMAIN` | optional | Base domain for published subdomains |
| `INSTANT_PREVIEW` | optional | Static snapshot previews on reload (default `true`) |
| `DB_AUTO_MIGRATE` | optional | Set to `false` to run `pnpm db:migrate` yourself |

For production, including Neon region selection, S3/R2 storage, and Cloudflare routing, see the **[self-hosting guide](docs/self-hosting.md)**.

## Development

| Command | Description |
|---|---|
| `pnpm dev` | Start the development server via Turborepo (http://localhost:3000) |
| `pnpm build` | Production build of every workspace |
| `pnpm test` | Unit and integration tests (Vitest, jsdom, PGlite) |
| `pnpm test:e2e` | Playwright end-to-end tests, run against a mocked AI backend (`MOCK_AI=true`) |
| `pnpm check-types` | Strict TypeScript check across all packages |
| `pnpm lint` / `pnpm lint:fix` | Biome lint and format check / auto-fix |
| `pnpm db:status` | Diagnose the database connection and migration state |
| `pnpm db:migrate` | Apply Drizzle migrations manually |
| `pnpm db:seed-templates` | Sync the curated template catalog into the database |

A Husky pre-commit hook runs `lint` and `check-types`. GitHub Actions runs lint, type checking and tests on every push and pull request.

### Engineering conventions

- **Spec first.** Each feature has a design spec in [`docs/specs/`](docs/specs) with numbered acceptance criteria, and is built as an end-to-end vertical slice.
- **Functional core.** Pure functions and immutable data by default, side effects at the edges, and explicit `Result` types or domain errors.
- **Strict types.** No `any` and strict null checks. Environment variables are validated with Zod at startup.
- **Folder-by-feature.** Components, hooks, actions and tests live together. Named exports only.
- **Accessible by default.** UI components target WCAG 2.1 AA.

## Roadmap

| Status | Milestone |
|---|---|
| ✅ | Core generation loop and live preview |
| ✅ | Visual canvas inspector and direct styling |
| ✅ | Self-healing verification engine |
| ✅ | Version history, snapshots and time-travel rollback |
| ✅ | Managed database viewer and client data tools |
| ✅ | One-click publishing and isolated live hosting |
| ✅ | Multi-modal generation from images and design links |
| 🚧 | Template library and starter project remixing |
| 🚧 | External databases (Neon, Supabase, Firebase) and Vercel publishing |
| 🗓️ | GitHub sync and full code export |
| 💭 | Team workspaces, credit billing, third-party service connectors |

The live, detailed plan is in [`docs/scope/scope.md`](docs/scope/scope.md), and release notes are in [`CHANGELOG.md`](CHANGELOG.md).

## Contributing

Contributions are welcome.

1. Fork the repo and create a branch from `main`.
2. For a new feature, open an issue first or add a spec under `docs/specs/`.
3. Make sure `pnpm lint`, `pnpm check-types` and `pnpm test` pass.
4. Open a pull request that explains what changed and why.

## Acknowledgments

sparkweb builds on [StackBlitz WebContainers](https://webcontainers.io), [PGlite](https://pglite.dev), [Drizzle ORM](https://orm.drizzle.team), the [Vercel AI SDK](https://ai-sdk.dev), [Radix UI](https://www.radix-ui.com), [TanStack Table](https://tanstack.com/table), [CodeMirror](https://codemirror.net) and [Monaco](https://microsoft.github.io/monaco-editor/).

## License

Released under the [MIT License](LICENSE). Code generated by sparkweb belongs to you.
