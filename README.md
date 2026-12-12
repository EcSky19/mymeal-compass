# MyMeal Compass

**Your meal plan, adapted to your real day.**

MyMeal Compass is a mobile-first, installable web app (PWA) for meal planning, nutrition tracking and sustainable weight management. Most calorie trackers start from a blank food diary. This one starts from the **weekly meal plan you already follow**, tracks what you **actually eat** against it, and helps you decide **what to eat next** when the day doesn't go to plan.

It is a multi-user app: anyone can sign up, import their own plan, and set their own targets and preferences. Every user's data is private to their account and isolated in the database with row-level security.

<p align="center">
  <img src="docs/screenshots/13-desktop-dark.png" alt="Today dashboard on desktop, dark mode" width="760">
</p>

---

## Contents

1. [Why it's different](#why-its-different)
2. [Features](#features)
3. [Screenshots](#screenshots)
4. [How it works](#how-it-works)
5. [Tech stack](#tech-stack)
6. [Architecture](#architecture)
7. [Data model](#data-model)
8. [Project structure](#project-structure)
9. [Getting started (local)](#getting-started-local)
10. [Environment variables](#environment-variables)
11. [Database and migrations](#database-and-migrations)
12. [Supabase setup](#supabase-setup)
13. [API configuration](#api-configuration-openai-usda-google)
14. [Deploying to Vercel](#deploying-to-vercel)
15. [Installing on a phone](#installing-on-a-phone-pwa)
16. [API reference](#api-reference)
17. [Testing](#testing)
18. [Security and privacy](#security-and-privacy)
19. [Roadmap](#roadmap)
20. [Troubleshooting](#troubleshooting)
21. [Scripts](#scripts)

---

## Why it's different

| | Typical calorie tracker | MyMeal Compass |
| --- | --- | --- |
| Meal planning | Generic, or built by hand | Your own imported, approved weekly plan |
| Food tracking | Search and log every food | One tap to mark a planned meal as eaten |
| Partial meals | Re-enter everything | Adjust any ingredient (3 oz of a 5 oz chicken portion) and totals recalculate |
| Unplanned meals | Record the excess | Log it, and the rest of the day adapts (Phase 2) |
| Eating out | Search individual foods | Nearby meals that fit your plan (Phase 3) |
| Groceries | A separate app | Shopping list generated from your plan |
| Tone | Streaks and red numbers | Occasional deviations are normal. Nothing suggests skipping meals or compensating |

---

## Features

Status key: ✅ available now · 🧪 partial (works, more coming) · 🗓️ planned for a later phase.

### Accounts and onboarding ✅
- Email + password sign-up, password sign-in, or a one-time magic link (Supabase Auth).
- A 5-step onboarding wizard for any user: about you, a starting preset, daily targets, food preferences, and how to start (import your own plan, use the sample Mediterranean plan, or add meals yourself).
- Presets: **Mediterranean weight loss** (about 1,750 kcal, 115–130 g protein, Greek/Turkish/Mediterranean preferences and exclusions), **Balanced high protein**, and **Start from scratch**.

### Settings and profile ✅
- Name, units (US lb/in or metric kg/cm, converted automatically), time zone, main goal, starting/goal weight, optional height, sex and birth year, light/dark/system theme.
- **Nutrition targets:** daily calories and a protein range. Targets are versioned by date, so past days keep the targets they were planned with. Targets never change automatically.
- **Food preferences:** favourite cuisines, foods you enjoy, ingredients to never suggest, cooking methods to use and avoid, egg styles, usual meal times and free-text notes.
- **Your data:** export everything as JSON, sign out, or permanently delete the account and all files.

### Meal plan import ✅
- Upload **PDF, Word (.docx), Excel (.xlsx), text/CSV, or an image**, paste text, or enter a plan by hand.
- Extracts days, meal slots, dish names, ingredients, quantities, units, calories, protein, carbs, fat, preparation notes and printed totals.
- A deterministic table reader handles common layouts with no AI at all. It reads the bundled sample plan exactly: all 28 meals, every printed daily total matched.
- When the layout isn't recognised (or for images), OpenAI structured outputs extract the plan if an API key is configured.
- **Review before activating:** every meal and day total is recomputed by code and compared with the document. Mismatches are flagged. Values from the document are labelled *Imported*; anything else is labelled as an estimate or as entered by you.
- Edit anything on the review screen (names, slots, days, times, ingredients, values), add or remove meals, then approve, optionally making it your active plan.
- Save multiple plans. Duplicate, rename, edit, activate or archive them at any time.

### Today dashboard ✅
- Date navigation (yesterday, today, upcoming days).
- Calorie ring (remaining, or over) and protein ring (left to your minimum), meals-completed bar, planned vs eaten summary.
- Weight strip: current, starting, goal and total lost.
- Meal cards for breakfast, lunch, snack and dinner with a plate illustration coloured by food group, time, planned calories and protein, ingredients with quantities (plus metric/US hints), preparation notes and status.
- **Actions on every meal:**
  - **Mark as eaten** (one tap on the circle) and **Undo**, with an undo shortcut in the confirmation toast.
  - **Modify portion:** tick off ingredients you didn't eat, or change any quantity in any compatible unit (oz ↔ g, tsp ↔ tbsp ↔ cup). Totals recalculate live.
  - **Replace meal:** pick another meal from your plan (sorted by slot and calorie closeness), a favorite, or enter one manually. The original is kept and can be restored.
  - **Find nearby alternative:** links to Explore (Phase 3).
  - **Skip meal** and **Unskip**.
  - **Reschedule:** change the time, or move the meal to another day or slot.
  - **Edit today's plan:** change serving size (0.5×, 0.75×, 1.25×, custom) or swap individual ingredients for this day only.
  - **Save favorite.**
- **Log unplanned meal:** description, calories, protein and optional carbs/fat; mark whether it replaced a planned meal or was eaten in addition.
- **Assistant note:** a plain-language summary computed from your logged data (for example, whether your remaining calories cover your planned meals and whether protein is on track).

### Meal statuses ✅
`Planned`, `Eaten`, `Partly eaten`, `Modified` (more than planned), `Replaced`, `Skipped`. Planned and actual values are always stored separately, and editing an eaten meal updates the same entry instead of creating a duplicate.

### Weekly meal planner ✅
- Monday–Sunday calendar with planned vs eaten calories and protein per day and for the week, plus completion bars.
- Tap a meal to **move** it to another day or slot, **swap** it with another meal, **duplicate** it to another day, **save it as a favorite**, or remove an added meal.
- **Add a meal** to any day from your favorites.
- Browse previous and future weeks. Future days are previews of your plan until you change them.

### Favorites, history and progress ✅
- **Favorite meals:** saved snapshots you can reuse to replace a meal or add one to a day.
- **Food history:** a permanent record of what you actually ate, by day, with unplanned and partial entries marked. Changing your plan never rewrites it.
- **Progress:** record weight (any past date), see the 7-day rolling average, total lost, distance to goal, progress bar and a trend line.

### Grocery list ✅
- Generated from the meals still ahead of you this week, and updated when you move, replace or edit meals.
- Identical ingredients are combined across meals and units, grouped by aisle (meat and poultry, seafood, dairy and eggs, vegetables, fruits, grains/bread/potatoes, nuts, oils and seasonings, other).
- Shows US and metric amounts, scales by the number of people eating, and lets you tick off items or mark them as already at home.

### AI assistant 🧪
- Today: answers common questions straight from your logged data, with no AI involved (calories remaining, protein, what's next, this week's adherence).
- Phase 2 adds the conversational assistant (see [Roadmap](#roadmap)).

### Installable app ✅
- Installs on iPhone, Android and desktop, with an app icon, standalone window, shortcuts and an offline screen. Personal data is never cached offline.

---

## Screenshots

| Today (mobile) | Partial portion | Meal replaced |
| --- | --- | --- |
| <img src="docs/screenshots/03-today.png" width="230" alt="Today dashboard on mobile"> | <img src="docs/screenshots/05-portion-sheet.png" width="230" alt="Modify portion sheet"> | <img src="docs/screenshots/07-replaced.png" width="230" alt="Replaced dinner and partly eaten lunch"> |

| Weekly planner | Import review | Grocery list |
| --- | --- | --- |
| <img src="docs/screenshots/08-week.png" width="230" alt="Weekly planner"> | <img src="docs/screenshots/09-import-review.png" width="230" alt="Import review screen"> | <img src="docs/screenshots/11-grocery.png" width="230" alt="Grocery list"> |

| Progress | Landing page |
| --- | --- |
| <img src="docs/screenshots/12-progress.png" width="230" alt="Progress"> | <img src="docs/screenshots/14-landing.png" width="460" alt="Landing page"> |

---

## How it works

### Planned vs actual

```
Weekly template (your approved plan)        meal_plan_templates → meals → meal_ingredients
        │  copied once per day ("materialized")
        ▼
Daily plan (frozen snapshot = PLANNED)       daily_meal_plans → daily_meals → daily_meal_ingredients
        │  you eat (all, part, more, or something else)
        ▼
Consumption logs (ACTUAL)                    consumption_logs → consumption_log_items
Audit trail of every change                  meal_adjustments
```

- **Today** is copied from your active plan the first time you open it, along with that day's targets.
- **Future days** are shown as previews of the template. They are copied the moment you change something on them (move, replace, resize).
- **Past days** show exactly what was recorded. Editing or switching plans never touches them.
- When you **activate a different plan** or **edit the active plan**, today and future days that you haven't touched are refreshed. Days with any log or change keep their own copy.

### Logging rules
- One active log per meal, enforced by a unique index. Editing an eaten meal updates that log and increments its `revision`.
- **Undo** voids the log (`voided_at`) instead of deleting it.
- **Replace** keeps the original meal (status `replaced`) and inserts the replacement in the same slot and time. **Undo replacement** removes the replacement, voids its log and restores the original.
- Logging is allowed for today and past days. Future days can be planned (moved, replaced, resized) but not logged.
- Every action writes a `meal_adjustments` row with before/after snapshots.

### Deterministic math
All nutrition arithmetic lives in pure, unit-tested functions in `src/lib/nutrition/`:

| Module | Responsibility |
| --- | --- |
| `units.ts` | Parse portions (`3 ½ oz`, `¾ cup`, `5–6 olives`), convert mass and volume units, format quantities |
| `calc.ts` | Sum and scale nutrients, portion ratios, consume a meal ingredient-by-ingredient, day summary (remaining, over, protein left, completion %) |
| `engine.ts` | State transitions: complete, undo, skip, reschedule, replace, revert, edit plan, scale, log unplanned, void |
| `validate.ts` | Recompute imported totals, compare with printed totals, Atwater (4/4/9) consistency, missing values, off-target days |
| `grocery.ts` | Combine ingredients across meals and units, US/metric output, per-person scaling |
| `categorize.ts` | Grocery aisle for an ingredient name |

AI is used to understand documents (and, from Phase 2, descriptions and photos). Its output is always schema-validated and re-totalled by code. The app never relies on AI arithmetic.

### Unknown values
If a source doesn't give carbohydrates or fat, they are stored as `null` (not zero) and shown as "not provided". Calories and protein are still complete.

---

## Tech stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, TypeScript |
| Styling | Tailwind CSS v4 with shadcn/ui-style components (Radix Dialog/Slot, class-variance-authority), lucide icons |
| Fonts | Inter (UI), Fraunces (headings) via `next/font` |
| Data fetching | SWR on the client against JSON route handlers |
| Validation | zod on every API input and on all AI output |
| Database | PostgreSQL on Supabase, accessed with `postgres` (postgres.js) |
| Auth | Supabase Auth with `@supabase/ssr` cookies |
| Files | Supabase Storage (private buckets) |
| AI | OpenAI Responses API with structured outputs (`openai` SDK, `zodTextFormat`) |
| Documents | `unpdf` (PDF), `mammoth` (DOCX), `exceljs` (XLSX) |
| Tests | Vitest (unit + integration), Playwright (end-to-end checks during development) |
| Hosting | Vercel |

---

## Architecture

```
Browser (installable PWA)
  Static page shells + client components, SWR cache
        │  fetch /api/*  (JSON, same-origin cookies)
        ▼
src/proxy.ts            refreshes the Supabase session, redirects signed-out visitors to /login
        ▼
Route handlers          src/app/api/**/route.ts
  route() wrapper:      connection() (always per-request) → getSessionUser() → zod → service → JSON
  rateLimit():          per-user fixed window in Postgres (imports: 20/hour)
        ▼
Services                src/lib/services/*  (day materialization, templates, imports, favorites, account…)
   │                         └─ pure engine  src/lib/nutrition/*  (no I/O)
   ▼
withUser(userId, tx)    BEGIN; set request.jwt.claims = {sub: userId}; SET LOCAL ROLE authenticated; …; COMMIT
        ▼
PostgreSQL (Supabase)   RLS: user_id = auth.uid() on every user table
```

Key decisions:

- **RLS is enforced for server code too.** Even though the server connects with a privileged connection string, each request runs as the `authenticated` role with the user's id in `request.jwt.claims`, exactly like Supabase's own APIs. A query bug can't read another user's rows.
- **No personal data is prerendered or cached on the server.** Pages are static shells; data is fetched per request from `/api/*` with `Cache-Control: no-store`.
- **All secrets stay on the server.** Modules that read keys import `server-only`.
- **Transactions per action.** Each day action loads the day, applies one engine transition, and persists the diff in a single transaction, with a row lock on the day to serialize concurrent taps.

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Data model

Defined in [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).

| Table | Purpose |
| --- | --- |
| `profiles` | One row per user: name, time zone, units, goal, starting/goal weight, theme |
| `user_preferences` | Cuisines, liked foods, exclusions, cooking methods, egg styles, meal times, notifications |
| `nutrition_targets` | Calories and protein range, versioned by `effective_from` date |
| `food_items` | Nutrition per 100 g with source and confidence (shared catalog or user-owned) |
| `ingredients` | Canonical ingredient names and grocery category |
| `meal_plan_imports` | Uploaded file path, raw text, extraction, validation, extractor, status |
| `meal_plan_templates` | Saved weekly plans; one active per user |
| `meals` / `meal_ingredients` | Template meals by weekday and slot, with ingredient lines and printed totals |
| `daily_meal_plans` | Snapshot of a day: local date, time zone, template, targets, customized flag |
| `daily_meals` / `daily_meal_ingredients` | That day's meals (planned values), status, origin, replacement link |
| `consumption_logs` / `consumption_log_items` | What was actually eaten, per meal and per ingredient; revision and void fields |
| `meal_replacements` | Alternatives offered and chosen (used from Phase 2) |
| `meal_adjustments` | Append-only audit trail of every change |
| `weight_measurements`, `body_measurements`, `activity_logs` | Progress tracking |
| `grocery_lists` / `grocery_list_items` | Persisted shopping lists (Phase 4) |
| `favorite_meals` | Self-contained meal snapshots |
| `ai_conversations` / `ai_messages` | Assistant history, including pending actions awaiting confirmation |
| `weekly_reports` | Deterministic metrics plus AI narrative |
| `rate_limits` | Per-user request counters |

Every ingredient line carries `nutrition_source` (`imported`, `usda`, `open_food_facts`, `restaurant`, `user`, `ai_estimate`, `calculated`) and `confidence` (`high`, `medium`, `low`).

---

## Project structure

```
├── docs/
│   ├── ARCHITECTURE.md            architecture and data-flow notes
│   └── screenshots/
├── public/
│   ├── icons/                     PWA icons (generated from icon.svg)
│   └── sw.js                      service worker (app shell only)
├── scripts/
│   ├── build-icons.mjs            regenerate PWA icons
│   ├── build-sample-plan.ts       regenerate the sample plan JSON from the PDF
│   └── local-db/                  local Supabase stand-in + setup script
├── src/
│   ├── app/
│   │   ├── (app)/                 signed-in pages: today, plan, import, assistant, explore,
│   │   │                          progress, grocery, favorites, history, reports, settings, onboarding
│   │   ├── api/                   route handlers (see API reference)
│   │   ├── auth/callback/         Supabase email-link landing
│   │   ├── login/, offline/       public pages
│   │   ├── manifest.ts            PWA manifest
│   │   └── page.tsx               landing page
│   ├── components/
│   │   ├── ui/                    button, card, sheet, input, chips, toast, rings, states
│   │   ├── meals/                 meal card, sheets (portion, replace, reschedule, serving, unplanned)
│   │   ├── today/, plan/, import/, settings/, progress/, grocery/, assistant/, app/
│   ├── data/                      presets, sample plan JSON
│   ├── lib/
│   │   ├── nutrition/             pure engine + tests
│   │   ├── import/                schema, heuristic parser, text extraction + tests
│   │   ├── ai/                    OpenAI client and plan extraction
│   │   ├── services/              database services
│   │   ├── db/client.ts           postgres.js + withUser()
│   │   ├── auth/, supabase/       session helpers
│   │   └── api.ts, env.ts, dates.ts, validators.ts
│   └── proxy.ts                   session refresh + auth redirect
├── supabase/migrations/           0001_init.sql, 0002_storage.sql
└── tests/
    ├── fixtures/                  sample-mediterranean-plan.pdf
    └── integration/               services + RLS on real Postgres
```

---

## Getting started (local)

You can run the full app locally without a Supabase account.

**Requirements:** Node.js 20+ (22 recommended), npm, PostgreSQL 15+.

```bash
git clone https://github.com/EcSky19/mymeal-compass.git
cd mymeal-compass
npm install

cp .env.example .env.local
```

Edit `.env.local`:

```bash
DATABASE_URL=postgres://postgres@localhost:5432/mmc
AUTH_MODE=dev
```

Create the database and apply the schema:

```bash
DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run db:local
```

This creates the `mmc` database, applies a small local stand-in for Supabase's `auth` schema and roles ([`scripts/local-db/supabase-stub.sql`](scripts/local-db/supabase-stub.sql)), then runs `0001_init.sql`. The same migrations and RLS policies run unchanged.

Start the app:

```bash
npm run dev
```

Open http://localhost:3000, click **Sign in**, and enter any email. A banner confirms you're in development sign-in mode. In onboarding, choose **Mediterranean weight loss** and **Use the sample Mediterranean plan** to see a fully populated week.

> `AUTH_MODE=dev` skips passwords and is refused when `NODE_ENV=production`. Never use it against a real Supabase database.

---

## Environment variables

Copy [`.env.example`](.env.example) to `.env.local` (local) or add these in your host's settings (Vercel).

| Variable | Required | Exposed to browser | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Yes** | No | PostgreSQL connection string. On Supabase use the **transaction pooler** URL (port 6543); the client sets `prepare: false` for it. |
| `NEXT_PUBLIC_SUPABASE_URL` | Production | Yes | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production | Yes | Supabase anon (publishable) key, used only for the sign-in cookie flow. |
| `SUPABASE_SERVICE_ROLE_KEY` | Production | **No** | Uploads to private Storage and account deletion. Keep secret. |
| `AUTH_MODE` | No | No | `dev` for local email-only sign-in. Leave unset in production. |
| `OPENAI_API_KEY` | No | No | Enables AI extraction for plans the table reader can't parse, and image uploads. |
| `OPENAI_MODEL` | No | No | OpenAI model for extraction. Default `gpt-5.5`. |
| `USDA_FDC_API_KEY` | Later | No | USDA FoodData Central lookups (Phase 2). |
| `GOOGLE_MAPS_API_KEY` | Later | No | Google Places / Maps for Find Food Near Me (Phase 3). |

Only `NEXT_PUBLIC_*` variables are bundled into client code. Everything else is read in [`src/lib/env.ts`](src/lib/env.ts), which imports `server-only`.

---

## Database and migrations

| File | What it does | Where to run |
| --- | --- | --- |
| [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) | Enums, all tables and indexes, `updated_at` triggers, sign-up trigger (creates profile + preferences), RLS policies, grants | Supabase and local |
| [`supabase/migrations/0002_storage.sql`](supabase/migrations/0002_storage.sql) | Private buckets `meal-plan-uploads` and `progress-photos` (10 MB limit) with per-user folder policies | Supabase only |
| [`scripts/local-db/supabase-stub.sql`](scripts/local-db/supabase-stub.sql) | Local stand-in for `auth.users`, `auth.uid()`, `anon`/`authenticated` roles | Local only, never on Supabase |

**Applying to Supabase:** either paste each file into the SQL editor in order, or with the Supabase CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

**Changing the schema:** add a new numbered file (`0003_…sql`). Don't edit migrations that have already run in production.

Important constraints enforced by the database:
- One active template per user (`one_active_template_per_user`).
- One daily plan per user per date.
- One non-voided consumption log per daily meal (`one_active_log_per_meal`).
- Targets between 800 and 6,000 kcal; protein max ≥ min.

---

## Supabase setup

1. **Create a project** at [supabase.com](https://supabase.com). Note the database password.
2. **Run the migrations** (`0001_init.sql`, then `0002_storage.sql`) as described above.
3. **Authentication → Providers:** keep Email enabled. Decide whether to require email confirmation (recommended for a public app).
4. **Authentication → URL configuration:**
   - Site URL: your production URL, for example `https://mymeal-compass.vercel.app`.
   - Redirect URLs: add `https://<your-domain>/auth/callback` and, for local testing with real auth, `http://localhost:3000/auth/callback`.
5. **Project Settings → API:** copy the Project URL, the anon key and the service role key.
6. **Project Settings → Database → Connection string:** copy the **Transaction pooler** URI (port 6543) into `DATABASE_URL`.
7. Leave `AUTH_MODE` unset. Restart the app.

The `on_auth_user_created` trigger creates the profile and preferences rows on sign-up. Onboarding fills them in.

---

## API configuration (OpenAI, USDA, Google)

### OpenAI (optional in Phase 1)
- Create a key at platform.openai.com and set `OPENAI_API_KEY`. Optionally set `OPENAI_MODEL`.
- Used by [`src/lib/ai/extract-plan.ts`](src/lib/ai/extract-plan.ts) with structured outputs: the model must return data matching a strict schema, which is then validated again with zod and re-totalled by code.
- The prompt tells the model to copy values only when printed in the document, to mark anything else as an estimate, and never to compute totals.
- Without a key: PDFs, Word, Excel and text that use a clear table or bullet layout still import with the built-in reader; images and unusual layouts ask the user to paste text or enter the plan manually.

### USDA FoodData Central (Phase 2)
- Get a free key at fdc.nal.usda.gov/api-key-signup and set `USDA_FDC_API_KEY`. Used to look up nutrition for estimates and ingredient swaps.

### Google Places / Maps (Phase 3)
- Enable **Places API (New)** in Google Cloud, create a key restricted to that API, and set `GOOGLE_MAPS_API_KEY`. Requests will be made server-side only, sending coordinates and a cuisine keyword, never health data.

---

## Deploying to Vercel

1. Push the repository to GitHub (already done for this repo).
2. In Vercel, **Add New → Project** and import `mymeal-compass`. The framework is detected as Next.js; no build settings need changing.
3. Add the environment variables from the table above for **Production** (and **Preview** if you want preview deployments to work against a separate Supabase project).
4. Deploy.
5. Add the deployment URL to Supabase's Site URL and redirect URLs (see [Supabase setup](#supabase-setup)).
6. Optional: add a custom domain in Vercel and update the Supabase URLs to match.

**Checklist before sharing publicly**
- [ ] `AUTH_MODE` is **not** set in production.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is set only as a server environment variable.
- [ ] Both migrations have run.
- [ ] Email confirmation and redirect URLs are configured.
- [ ] Sign up with a test account and complete onboarding end to end.

---

## Installing on a phone (PWA)

- **iPhone (Safari):** open the site → Share → **Add to Home Screen**.
- **Android (Chrome):** open the site → menu → **Install app**.
- **Desktop (Chrome/Edge):** click the install icon in the address bar.

The service worker ([`public/sw.js`](public/sw.js)) caches static assets and an offline page only. API responses (your health data) are never cached.

---

## API reference

All endpoints are same-origin JSON, require a signed-in session (except `/api/auth/*`), validate input with zod, and return `{ error, code, issues? }` with an appropriate status on failure (`400` invalid, `401` signed out, `404` not found, `409` not allowed in the meal's current state, `413` file too large, `415` unsupported file, `422` unreadable plan, `429` rate limited).

### Account and profile
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/me` | Profile, preferences, current targets, today's local date, latest weight, active plan, feature flags |
| `POST` | `/api/onboarding` | Save profile, targets, preferences, first weight, and optionally add the sample plan |
| `PUT` | `/api/profile` | Update profile |
| `PUT` | `/api/preferences` | Update food preferences |
| `PUT` | `/api/targets` | Set targets from today onward |
| `GET`/`POST` | `/api/weights` | List or record weight measurements |
| `GET` | `/api/account/export` | Download all your data as JSON |
| `DELETE` | `/api/account` | Delete account and data. Body: `{ "confirm": "DELETE" }` |
| `POST` | `/api/auth/logout` | Sign out |
| `POST` | `/api/auth/dev-login` | Local only (`AUTH_MODE=dev`): sign in with an email |

### Days and meals
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/day/{date}` | A day's meals, logs, unplanned items, targets and summary |
| `POST` | `/api/day/{date}/actions` | Apply one action (see below); returns the updated day |
| `POST` | `/api/day/{date}/start` | Start tracking a past day from the active plan |
| `POST` | `/api/day/{date}/meals` | Add a meal (e.g. from a favorite) to a day |
| `DELETE` | `/api/day/{date}/meals/{mealId}` | Remove an added or moved planned meal |
| `GET` | `/api/week/{date}` | The Monday–Sunday week containing `date` |
| `POST` | `/api/week/move` | Move a planned meal to another day/slot |
| `POST` | `/api/week/swap` | Swap two planned meals |

Actions for `POST /api/day/{date}/actions` (field `action`):

| Action | Fields | Effect |
| --- | --- | --- |
| `complete` | `meal_id`, optional `consumption: [{ ingredient_id, quantity, unit? }]` | Log the meal (full portion by default). Re-sending edits the same log |
| `undo` | `meal_id` | Void the log, or unskip |
| `skip` | `meal_id` | Mark skipped |
| `reschedule` | `meal_id`, `time` (`HH:MM` or null) | Change the time |
| `scale` | `meal_id`, `factor` | Change today's serving size |
| `edit` | `meal_id`, optional `name`, `instructions`, `lines` | Edit today's planned ingredients |
| `replace` | `meal_id`, `source`, `name`, `lines`, optional `instructions` | Replace with another meal |
| `revert_replace` | `meal_id` (the replacement) | Restore the original |
| `log_unplanned` | `description`, `kcal`, `protein_g`, `carbs_g`, `fat_g`, optional `replaces_meal_id` | Log unplanned food |
| `void_log` | `log_id` | Remove an unplanned entry |

Example:

```bash
curl -X POST https://<host>/api/day/2026-12-12/actions \
  -H 'content-type: application/json' --cookie '<session cookies>' \
  -d '{"action":"complete","meal_id":"<uuid>","consumption":[{"ingredient_id":"<uuid>","quantity":3,"unit":"oz"}]}'
```

### Meal plans and import
| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/templates` | List saved plans with averages |
| `GET`/`PATCH`/`DELETE` | `/api/templates/{id}` | View, rename, archive a plan |
| `POST` | `/api/templates/{id}/activate` | Make a plan active |
| `POST` | `/api/templates/{id}/duplicate` | Copy a plan |
| `PUT` | `/api/templates/meals/{mealId}` | Edit a meal in a plan |
| `POST` | `/api/templates/sample` | Add the sample Mediterranean plan |
| `POST` | `/api/imports` | `multipart/form-data` with `file`, or JSON `{ "text": "…" }`. Returns the extracted plan and validation |
| `POST` | `/api/imports/validate` | Re-validate an edited plan |
| `POST` | `/api/imports/approve` | `{ import_id, plan, activate }` → creates the plan |
| `DELETE` | `/api/imports/{id}` | Discard an import |

### Other
| Method | Path | Description |
| --- | --- | --- |
| `GET`/`POST` | `/api/favorites` | List, or save from `{ daily_meal_id }` / `{ template_meal_id }` |
| `DELETE` | `/api/favorites/{id}` | Remove a favorite |
| `GET` | `/api/history?from=&to=` | Logged food and daily totals for a date range |

---

## Testing

```bash
npm test               # unit tests (Vitest)
npm run typecheck      # TypeScript
npm run lint           # ESLint

# Integration tests against a real Postgres with the migrations applied:
DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run db:local
TEST_DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run test:integration
```

**Unit tests (58)** cover:
- Portion parsing (fractions, ranges, plurals) and unit conversion.
- Nutrient sums, unknown macros, and portion scaling: 5 oz planned, 3 oz eaten → calories and protein recalculated; grams vs ounces; larger portions.
- Meal completion: full, partial, deselected ingredients, larger-than-planned, nothing eaten.
- Editing a completed meal updates the same log (no duplicates); undo; complete again after undo; unskip.
- Replacement meals: original kept, logging the replacement, refusing to replace a logged meal, revert voids the replacement's log.
- Unplanned meals in addition to, or instead of, a planned meal.
- Day summary using the spec's example (500 + 850 kcal eaten → 400 kcal remaining).
- Import of the sample PDF: 28 meals, every printed meal and day total matched, discrepancies detected.
- Grocery aggregation across units and people.

**Integration tests (6)** run the services on PostgreSQL as two users and check day materialization, complete → partial edit → undo with the audit trail, replacement and revert without touching the template, moving meals across days, data export, and that RLS blocks one user from reading or writing the other's rows.

During development the app was also exercised end to end in Chrome (16 flows: sign-in, onboarding, eat, partial portion, replace, unplanned, undo, weekly move, PDF import, grocery, weight, settings, dark mode, landing) with no console errors.

---

## Security and privacy

- **Authentication:** Supabase Auth, HTTP-only cookies refreshed in `src/proxy.ts`; the server verifies users with `auth.getUser()`.
- **Authorization:** RLS on every user table, applied to server queries via `withUser()`.
- **Secrets:** server-only modules; the service role key never reaches the browser.
- **Input validation:** zod on every route, size and type checks on uploads (10 MB), validated date and id parameters.
- **Rate limiting:** per-user windows stored in Postgres (import endpoint: 20 per hour).
- **Files:** private Storage buckets, stored under the user's own folder.
- **Location (Phase 3):** requested only when you open Find Food Near Me, or you type an address. Coordinates are not stored unless you opt in (`location_history_opt_in`). Only coordinates and a cuisine keyword are sent to Google.
- **Your control:** export all data as JSON; delete your account, which removes every row (cascades from `auth.users`) and your files.
- **Not medical advice:** targets are user-chosen and never changed automatically.

---

## Roadmap

### Phase 1: Core application ✅
- [x] Authentication and onboarding for any user
- [x] Personal preferences and versioned targets
- [x] Meal plan import (PDF, Word, Excel, text, images with AI, manual) with review and validation
- [x] Daily dashboard and meal completion tracking
- [x] Ingredient-level nutritional calculations
- [x] Weekly calendar
- [x] Persistent database with history and audit trail
- [x] Also delivered early: favorites, food history, weight log, grocery list, installable PWA

### Phase 2: AI nutrition intelligence
- [ ] Natural-language food logging ("two slices of pepperoni pizza and a small Coke"), with confidence shown before saving
- [ ] AI meal replacements: asks where you are (home, work, traveling, restaurant, grocery, takeout) and offers at least three options matched to remaining calories, protein, preferences and exclusions
- [ ] Daily adjustment engine: after an unplanned meal or change, proposes changes to the remaining meals with a side-by-side comparison; accept all, accept some, edit, keep the original, or recalculate. Never alters eaten meals or the template; never suggests skipping necessary meals, extreme restriction or compensatory exercise
- [ ] Conversational assistant with tool calling over your real data; asks before changing anything
- [ ] USDA FoodData Central and Open Food Facts lookups

### Phase 3: Location-based food discovery
- [ ] Location permission on demand, or manual address/ZIP
- [ ] Nearby restaurants, grocery stores, delis and takeout via Google Places
- [ ] Specific menu items with estimated calories and protein, source and confidence; price, hours, distance, travel time, rating, directions and ordering links
- [ ] Filters and replacement of a planned meal with the chosen option

### Phase 4: Advanced tracking
- [ ] Interactive charts (Recharts): weight with rolling average, planned vs actual, adherence, unplanned frequency; week to year views
- [ ] Waist, body fat, steps, exercise, water, sleep, progress photos
- [ ] Persisted grocery lists synced across devices
- [ ] Weekly AI progress reports
- [ ] Configurable, non-judgmental notifications
- [ ] Barcode scanning and food photo analysis
- [ ] Apple Health integration where supported

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `DATABASE_URL is not set` | Add it to `.env.local` (local) or the Vercel project settings, then restart. |
| Every page sends me back to `/login` | Locally, set `AUTH_MODE=dev`. In production, check `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and that the site's domain is in Supabase's URL configuration. |
| `AUTH_MODE=dev is not allowed in production` | Remove `AUTH_MODE` from production environment variables. |
| `prepared statement … already exists` on Supabase | Use the transaction pooler URL (port 6543). The client already disables prepared statements. |
| Magic link opens "That sign-in link has expired" | Add `https://<domain>/auth/callback` to Supabase redirect URLs, and open the link in the same browser. |
| "We couldn't find a meal plan layout we recognise" | Paste the plan as text with one ingredient per line (`- 5 oz grilled salmon (290 kcal, 31.5 g protein)`), enter it manually, or set `OPENAI_API_KEY`. |
| Image import asks for AI | Image reading needs `OPENAI_API_KEY`. |
| Uploads aren't stored in Supabase Storage | Set `SUPABASE_SERVICE_ROLE_KEY` and run `0002_storage.sql`. Import still works without it; the file just isn't kept. |
| Today shows no meals | Activate a plan under **My meal plans**, or import one. Check that the plan has meals for that weekday. |

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Unit tests |
| `npm run test:integration` | Integration tests (needs `TEST_DATABASE_URL`) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run db:local` | Create a local database with the schema (needs `DATABASE_URL`) |
| `npm run build:sample` | Regenerate `src/data/sample-mediterranean-plan.json` from the sample PDF (fails if any total doesn't match) |
| `node scripts/build-icons.mjs` | Regenerate PWA icons from `public/icons/icon.svg` |

---

MyMeal Compass is a planning and tracking tool and does not provide medical advice. If you're unsure about the right targets for you, talk to a doctor or registered dietitian.
