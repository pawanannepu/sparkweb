# Self-hosting sparkweb with Neon

sparkweb needs one external service: a Postgres database. It stores everything there: users, projects, chat threads and their memory, snapshots, settings, encrypted provider keys, uploaded reference images, published sites and their routes. Any Postgres 15+ works. This guide uses [Neon](https://neon.com), which has a free plan and needs no server to manage.

## 1. Create the database

1. Sign up at [console.neon.tech](https://console.neon.tech).
2. Create a project:
   - **Postgres version:** the default (16 or newer).
   - **Region:** see [choosing a region](#choosing-a-region). You cannot change it later without moving the data.
3. On the project dashboard, click **Connect**:
   - Branch `main`, database `neondb`, role `neondb_owner`.
   - Make sure **Connection pooling** is on. The hostname then contains `-pooler`.
   - Copy the connection string.

You need the **connection string**. A Neon *API key* (Account settings → API keys) is for automating Neon's own control plane, and sparkweb does not use one.

## 2. Configure the app

```bash
cp apps/web/.env.example apps/web/.env.local
```

Set at least:

```bash
DATABASE_URL=postgresql://neondb_owner:...@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
AUTH_SECRET=$(openssl rand -hex 32)
SPARK_ENCRYPTION_KEY=$(openssl rand -hex 32)
```

Paste the Neon string unchanged. The app makes these adjustments for you:

| Neon detail | What the app does |
| --- | --- |
| `channel_binding=require` (postgres.js would send it to the server, which rejects it) | Removes it |
| TLS is mandatory | Adds `sslmode=require` if the URL lacks it |
| Pooled URLs go through PgBouncer in transaction mode | Uses unnamed statements (`prepare: false`) for pooled connections |
| Migrations need a direct session | Derives the direct host by dropping `-pooler`, or uses `DATABASE_URL_UNPOOLED` if set |
| Free computes scale to zero after 5 minutes idle | Closes idle connections after 20 s and allows 15 s to wake a compute |

## 3. Check and start

```bash
pnpm install
pnpm db:status          # connects, reports latency and pending migrations
pnpm dev                # or: pnpm build && pnpm --filter web start
```

The server applies pending migrations on startup. It holds a Postgres advisory lock, so several instances starting together are safe. To manage migrations yourself, set `DB_AUTO_MIGRATE=false` and run `pnpm db:migrate`.

When `pnpm db:status` fails, it explains why: wrong password, host not found, timeout (VPN, firewall or a Neon IP allowlist), or a missing database.

## Choosing a region

Latency that matters here is between the **sparkweb server** and the database, not the visitor's browser. Every page load makes several queries. A server on another continent adds 150–250 ms to each round trip, while one in the same region adds 1–5 ms.

Neon runs on AWS in:

| Neon region | Pick it when the sparkweb server runs in or near |
| --- | --- |
| `aws-us-east-1` N. Virginia | US East; Vercel `iad1` (Vercel's default) |
| `aws-us-east-2` Ohio | US Central or East |
| `aws-us-west-2` Oregon | US West; Vercel `pdx1`, `sfo1` |
| `aws-eu-central-1` Frankfurt | Central Europe; Vercel `fra1` |
| `aws-eu-west-2` London | UK and Ireland; Vercel `lhr1`, `dub1` |
| `aws-ap-southeast-1` Singapore | South and Southeast Asia, including **India** (no Neon region in India); Vercel `sin1`, `bom1` |
| `aws-ap-southeast-2` Sydney | Australia and New Zealand; Vercel `syd1` |
| `aws-sa-east-1` São Paulo | South America; Vercel `gru1` |

Rules of thumb:
- **Developing on your laptop:** choose the region nearest you.
- **Deploying to a platform:** first choose the platform's region, then the Neon region next to it. On Vercel, `regions` in `apps/web/vercel.json` sets the function region and overrides Project Settings. It is `sin1` (Singapore); change it if your database is elsewhere.
- Run `pnpm db:status` from where the server runs. A median under ~10 ms means the two are co-located.

Source: [Neon regions](https://neon.com/docs/introduction/regions), [connection pooling](https://neon.com/docs/connect/connection-pooling).

## Storage

Uploaded reference images, published site bundles and template previews go into the `stored_objects` table by default (`ARTIFACT_STORAGE_DRIVER=database`). Each server keeps a 48 MB in-memory cache of hot files.

Published sites can include a few MB of WebAssembly each, so they fill Neon's free storage quickly. Once you publish often, switch to object storage:

```bash
ARTIFACT_STORAGE_DRIVER=s3
S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
S3_BUCKET=sparkweb
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Instant previews (static builds of each verified version, shown on reload instead of booting WebContainers) are stored the same way, under `instant-previews/`. They are served from `spv-<id>.<your host>`, so wildcard DNS that already covers published sites covers them too. Each build runs `npm install` and `vite build` on the server; set `INSTANT_PREVIEW=false` to turn it off.

Live-site routing uses the `host_routes` table (`HOSTING_DRIVER=database`) unless you configure Cloudflare for SaaS (`HOSTING_DRIVER=cloudflare`).

Files from before the database driver existed, in the OS temp folder, are still served as a fallback.

## Moving an existing local database to Neon

```bash
pg_dump --no-owner --no-acl "postgres://postgres:postgres@localhost:5432/sparkweb" > sparkweb.sql
psql "<Neon direct URL, without -pooler>" < sparkweb.sql
```

Keep the same `SPARK_ENCRYPTION_KEY`, or saved provider keys can no longer be decrypted.
