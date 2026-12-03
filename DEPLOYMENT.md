# Deploying The Forgotten Guest to Vercel

The frontend is Vite static output. `/api/*` is one Vercel Node Function. Production records use Supabase PostgreSQL and Supabase Auth; local development keeps the existing SQLite file until hosted credentials are configured.

## 1. Connect Vercel and Supabase

1. Import this GitHub repository into Vercel as a Vite project.
2. Use `npm run build` and output directory `dist`.
3. Add Supabase from the Vercel Marketplace and choose the same/nearby region.
4. Configure these Production and Preview secrets (names may be mapped from integration-provided variables):

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
DATABASE_URL             # pooled PostgreSQL URL for functions
DATABASE_DIRECT_URL      # direct/session URL for migrations only
```

Never prefix service-role or database secrets with `VITE_`.

## 2. Apply the database migration

With the Supabase variables in a local ignored `.env`:

```bash
npm run db:migrate
```

This creates account-owned hotel tables, the new-account trigger, foreign keys and forced Row Level Security policies.

## 3. Deploy

Push only after review, then deploy from Vercel. The function at `api/[...path].mjs` imports the same API used locally.

After the first deployment, add the generated `https://<project>.vercel.app` URL to Supabase Auth's Site URL and redirect allow list. If email confirmation is enabled, verify the account before login.

## 4. Preserve selected local records

`data/hotel.db` is never modified by the migration tool.

Inventory local guests:

```bash
npm run db:import-sqlite
```

After registering the target Supabase account, select only the useful guest container:

```text
MIGRATE_GUEST_ID=<48-character local guest id>
MIGRATE_ACCOUNT_EMAIL=<registered email>
```

Then rerun `npm run db:import-sqlite`. The import is transactional and refuses to overwrite a target account that already has entries.

## 5. Hosted verification

Create or verify two test accounts, then set these only in the shell running the test:

```text
TEST_BASE_URL=https://<project>.vercel.app
TEST_ACCOUNT_A_EMAIL=...
TEST_ACCOUNT_A_PASSWORD=...
TEST_ACCOUNT_B_EMAIL=...
TEST_ACCOUNT_B_PASSWORD=...
```

Run:

```bash
npm run test:hosted
```

The test covers login, persistence after logout/login, cross-account list and mutation isolation, and the non-AI fallback when consent is disabled. Set `CLEANUP_TEST_ACCOUNTS=true` only when those accounts may be permanently deleted.
