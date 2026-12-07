# 0012: External databases and Vercel publishing

## Decisions

- Publish deploys to the **user's own Vercel account** using their token. Vercel builds the source; sparkweb records the real production URL.
- Without a token, sparkweb refuses to publish unless the install has its own public domain (`PLATFORM_DOMAIN` or `HOSTING_DRIVER=cloudflare`). It never reports a `localhost` address as published.
- Each project may connect one database: Neon, Supabase or Firebase. Credentials are encrypted with `SPARK_ENCRYPTION_KEY` and never written to snapshots.
- Connecting **rewires** the app: Spark rewrites its data layer, and later turns are told which database is connected.
- Neon's connection string is server only. Apps use `api/` functions with fixed, parameterized queries. There is no generic SQL endpoint.
- Supabase uses the anon or publishable key (secret keys are rejected). Firebase uses the web config.
- Rollback redeploys the earlier snapshot. Unpublish deletes the Vercel project.

## Acceptance criteria

1. A Vercel token is verified against Vercel before it is stored.
2. A publish ends `active` only when Vercel reports `READY`, with Vercel's URL. Otherwise it ends `failed` with the build log.
3. A database is saved only after a live connection test passes.
4. Server only secrets are never prefixed `VITE_` and never appear in published browser code.
5. Existing Database tab controls are unchanged.

## Not covered

- Copying in-browser (PGlite) rows to the connected database.
- Browsing the connected database in the Table Browser.
- Creating Supabase tables or Firestore rules (the user runs the generated file).
- Custom domains for Vercel sites (managed in Vercel).
