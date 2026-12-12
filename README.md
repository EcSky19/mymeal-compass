# MyMeal Compass

A mobile-first, installable web app (PWA) for personal meal planning and weight management. Each user imports or chooses a **weekly meal plan**, the app tracks what they **actually eat** against it, and (from Phase 2) helps them decide what to eat next when the day doesn't go to plan.

Multi-user from the start: every account has its own plans, logs, targets and preferences, isolated with PostgreSQL row-level security.

- Architecture and data model: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Database schema: [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)

## What works today (Phase 1)

| Area | Included |
| --- | --- |
| Accounts | Email + password or magic link (Supabase Auth), onboarding wizard, presets, export and delete account |
| Settings | Profile, units (US/metric), time zone, goal and weights, versioned nutrition targets, food preferences, exclusions, cooking methods, meal times, light/dark theme |
| Import | PDF, Word (.docx), Excel (.xlsx), text, images (needs AI), paste, manual entry. Review screen recomputes every total and flags mismatches; imported vs estimated values are labelled. Multiple plans can be saved, duplicated, renamed, activated, archived |
| Today | Calorie and protein rings, weight strip, completion %, meal cards with plate illustration, ingredients, metric hints, instructions. Mark as eaten, undo, ingredient-level portions (any compatible unit), replace (from plan, favorites, or manual), skip, reschedule or move to another day, edit today's servings/ingredients, save favorite, log unplanned meals (manual values) |
| Weekly plan | Monday–Sunday calendar with planned vs actual kcal and protein, move, swap, duplicate, add from favorites, previous/next weeks |
| Also | Favorites, food history, weight log with 7-day average, grocery list (combined quantities, US + metric, per-person scaling), installable PWA with offline shell |

Phase 2 (AI logging, AI replacements, adjustment engine, assistant), Phase 3 (Find Food Near Me) and Phase 4 (charts, reports, notifications, barcode/photo) have clearly labelled placeholder screens. The AI Assistant page already answers common questions from logged data without AI.

## Quick start (local, no Supabase account needed)

Requirements: Node 20+ and PostgreSQL 15+ running locally.

```bash
npm install
cp .env.example .env.local
# in .env.local set:
#   DATABASE_URL=postgres://postgres@localhost:5432/mmc
#   AUTH_MODE=dev
DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run db:local
npm run dev
```

Open http://localhost:3000, sign in with any email (dev mode shows a warning banner), and pick **Mediterranean weight loss** + **sample plan** in onboarding to see a fully populated week.

`AUTH_MODE=dev` uses a local stand-in for Supabase's `auth` schema (`scripts/local-db/supabase-stub.sql`) so the same migrations and RLS policies run unchanged. It is refused when `NODE_ENV=production`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection. On Supabase use the **transaction pooler** URL (port 6543). |
| `NEXT_PUBLIC_SUPABASE_URL` | prod | Supabase project URL (browser-safe). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | prod | Supabase anon key (browser-safe, needed for the auth cookie flow). |
| `SUPABASE_SERVICE_ROLE_KEY` | prod | Server only: private file uploads and account deletion. |
| `AUTH_MODE` | no | `dev` for local email-only sign-in. Leave unset in production. |
| `OPENAI_API_KEY` | no | Enables AI extraction for plans the table reader can't parse and for images. |
| `OPENAI_MODEL` | no | Defaults to `gpt-5.5`. |
| `USDA_FDC_API_KEY`, `GOOGLE_MAPS_API_KEY` | later | Phase 2–3 nutrition lookups and nearby food. |

All secrets are read in server-only modules (`src/lib/env.ts`); only the two `NEXT_PUBLIC_*` values reach the browser.

## Supabase setup

1. Create a project at supabase.com.
2. Run the migrations in order in the SQL editor (or `supabase db push`):
   `supabase/migrations/0001_init.sql`, then `0002_storage.sql` (private buckets and per-user policies).
3. Authentication → URL configuration: set the Site URL to your deployment and add `https://<your-domain>/auth/callback` to redirect URLs.
4. Copy the pooler connection string, project URL, anon key and service role key into your environment.

The app connects with `postgres.js` and, for every request, runs queries inside a transaction that sets `request.jwt.claims` and `SET LOCAL ROLE authenticated`, so RLS applies to server code exactly as it does to Supabase's own APIs.

## Deploying to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. Add the environment variables above (Production and Preview).
3. Deploy. The build is `next build`; no other steps are needed.
4. On a phone, open the site and use **Add to Home Screen** to install it.

## Testing

```bash
npm test                 # unit tests: units, portions, completion, undo, replacement, unplanned, import, grocery
npm run typecheck
TEST_DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run test:integration   # services + RLS on real Postgres
```

The integration suite creates two throwaway users, onboards them, and checks materialization, complete → partial edit → undo (one active log, full audit trail), replacement and revert (template untouched), moving meals across days, data export, and that one user can't read or write another's rows.

The import tests parse the bundled sample PDF (`tests/fixtures/sample-mediterranean-plan.pdf`) and assert that all 28 meals and every printed daily total match exactly.

## Key design rules

- **Deterministic math, separate from AI.** All totals, portions and validation live in `src/lib/nutrition` as pure, tested functions. AI output is schema-validated and re-totalled by code.
- **Planned ≠ actual.** Templates are the approved plan; each day gets a frozen snapshot; consumption logs record what was eaten. Undo voids a log instead of deleting it; edits bump a revision. Every change is written to `meal_adjustments`.
- **History is permanent.** Editing a plan only refreshes future days you haven't touched.
- **No guilt.** Over-target days are treated as normal; nothing suggests skipping meals or compensating.

## Project layout

```
src/app/(app)/…          pages: today, plan, import, assistant, explore, progress, settings, …
src/app/api/…            route handlers (auth, zod validation, rate limits)
src/lib/nutrition/       pure engine: units, calc, engine (state transitions), validate, grocery
src/lib/import/          heuristic parser, schema, text extraction (PDF/DOCX/XLSX)
src/lib/ai/              OpenAI structured-output extraction
src/lib/services/        database services (day materialization, templates, imports, account)
supabase/migrations/     schema, RLS, storage
```

## Regenerating the sample plan

`npm run build:sample` re-parses `tests/fixtures/sample-mediterranean-plan.pdf` into `src/data/sample-mediterranean-plan.json` and fails if any total doesn't match the document.
