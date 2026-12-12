# MyMeal Compass — Architecture

MyMeal Compass is a multi-user, mobile-first PWA. Each user's **approved weekly meal plan** is the foundation; the app tracks what they actually eat against it and adapts the rest of the day when it doesn't go to plan.

## Stack

| Concern | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript |
| UI | Tailwind CSS v4 with shadcn/ui-style primitives (Radix + CVA), lucide icons |
| Data | PostgreSQL on Supabase, accessed server-side with `postgres` (postgres.js) |
| Auth | Supabase Auth (email + password, magic link) via `@supabase/ssr` cookies |
| Files | Supabase Storage, private buckets (`meal-plan-uploads`, `progress-photos`) |
| AI | OpenAI API (structured outputs, tool calling) — server-side only |
| Nutrition data | USDA FoodData Central, Open Food Facts (server-side lookups) |
| Places / maps | Google Places API (New), Google Maps links (Phase 3) |
| Charts | Recharts (Phase 4 progress views) |
| Hosting | Vercel |

## Layers

```
Browser (PWA shell, client components, SWR)
   │  fetch /api/*  (JSON, zod-validated)
   ▼
Route handlers  src/app/api/**/route.ts
   │  getSessionUser()  → Supabase Auth (or dev auth locally)
   │  rateLimit()
   ▼
Services        src/lib/services/*      orchestration, transactions, audit trail
   │                 │
   │                 └─ Pure engine  src/lib/nutrition/*   (deterministic math, no I/O, unit-tested)
   ▼
DB access       src/lib/db/*            withUser(userId, tx => …)  → SET LOCAL ROLE authenticated
   ▼                                                               + request.jwt.claims (RLS enforced)
PostgreSQL (Supabase)
```

* **Deterministic math is separate from AI.** Every total, remaining amount, portion scale and validation check lives in `src/lib/nutrition` as pure functions. AI output (import extraction, estimates, suggestions) is parsed with zod and then *re-totalled by code*; AI arithmetic is never trusted.
* **RLS is enforced even for server code.** `withUser()` opens a transaction, sets `request.jwt.claims` to the signed-in user and switches to the `authenticated` role, so a bug in a query cannot read another user's rows.
* **Keys stay on the server.** Only `NEXT_PUBLIC_SUPABASE_URL` and the anon key reach the browser (needed for the auth cookie flow). OpenAI, USDA, Google and the database URL are server-only (`import "server-only"`).
* **Cache Components.** Pages are static shells; user data is fetched client-side from `/api/*`, so nothing personal is prerendered or cached on the server.

## Planned vs actual, and history

```
meal_plan_templates ─< meals ─< meal_ingredients          (the approved plan; edited only on purpose)
        │ materialize(date)
        ▼
daily_meal_plans ─< daily_meals ─< daily_meal_ingredients  (frozen snapshot for one local date = PLANNED)
                         │
                         └─< consumption_logs ─< consumption_log_items   (ACTUAL intake)
meal_adjustments  (append-only audit of every change: complete, undo, portion, skip, move, replace…)
meal_replacements (alternatives offered/accepted)
```

* A day is **materialized** (copied from the active template, with the day's targets) the first time it is viewed or changed. After that, editing the template never touches it. Future days that have not been customized and have no logs are refreshed when a new plan is activated.
* **Completion** creates one consumption log per daily meal (enforced by a partial unique index). Editing a completed meal updates that log and bumps `revision`; **undo** voids it (`voided_at`). Nothing is hard-deleted, so there are never duplicate entries and history is preserved.
* **Replacement** inserts a new daily meal (`origin = replacement`, `replaces_daily_meal_id`) and marks the original `replaced`; reverting is the reverse. The template is untouched.
* All dates are the user's **local date** (`profiles.timezone`), and logs store the timezone they were recorded in.
* Every ingredient line carries `nutrition_source` (imported / usda / ai_estimate / …) and `confidence`, so the UI can mark estimates.

## Meal statuses

| Status | Meaning |
| --- | --- |
| planned | nothing logged |
| completed | logged with every ingredient at its planned quantity |
| partial | logged, some ingredients reduced or left out, none increased |
| modified | logged with any ingredient increased or a unit/ingredient change |
| replaced | another meal was eaten instead (the replacement carries its own status) |
| skipped | intentionally not eaten |

Derived by `deriveStatus()` in `src/lib/nutrition/engine.ts`.

## Meal plan import pipeline

1. Upload (PDF, DOCX, XLSX, image, pasted text) or manual entry → `meal_plan_imports` row; the file goes to the private Storage bucket when Storage is configured.
2. Text extraction: `unpdf` (PDF), `mammoth` (DOCX), `exceljs` (XLSX); images go straight to the vision model.
3. Structuring: OpenAI structured output against the `ExtractedPlan` zod schema. Without an API key, a deterministic table parser handles plans laid out as `ingredient · portion · kcal · protein` rows (it parses the bundled sample plan exactly).
4. Validation (`validatePlan`): recomputes meal and day totals from ingredients, compares them with the totals printed in the document, checks Atwater consistency when macros are present, and flags missing values. Imported values stay labelled *imported*; filled gaps are *estimated*.
5. Review screen → user edits → **Approve** creates the template (optionally activates it). Multiple templates can be saved, duplicated and re-activated.

## Phase 2: suggestions and the assistant

```
Text / photo ──► parseFood ──► AI estimate (if configured) or reference parser
                                  │ items matching a reference food are re-totalled per gram
                                  ▼
                         allergen check ──► review in the sheet ──► log_unplanned { items }

Replace meal ──► suggestReplacements(context, note)
                   candidates: plan meals (same slot) + favorites + meal bank + AI ideas
                   ──► rankCandidates: allergen/exclusion guard → budget scaling (75–125 %) → fit → ≥ 3 options
                   ──► meal_replacements (proposed → accepted on replace)

Day changed ──► proposeAdjustment (pure)        applyAdjustment ──► editPlannedMeal per meal, audit "adjust"
                  flexible foods first, protein ≥ 85 %, flex ≥ policy minimum, never below the calorie floor,
                  meals already adjusted today are not shrunk again

Assistant ──► runAssistantAI (Responses API, strict tools, ≤ 6 rounds) or runAssistantRules
                read tools: get_day, get_week, get_preferences, estimate_food, suggest_*
                propose_* tools only validate and store a pending action on the message
              decideAction: claim under row lock (pending → done/dismissed) → runDayAction
```

* **Safety policy** (`src/lib/nutrition/safety.ts`): `assessTargets` blocks under-18 users and below-floor targets (unless supervised) and asks for acknowledgement for fast loss and condition-specific warnings. `suggestionPolicy` turns the private screening into numbers (calorie floor, minimum portion factor, whether proactive nudges are shown) and condition-neutral `ai_rules`. Only `ai_rules` reach a prompt.
* **Allergens** (`src/lib/nutrition/allergens.ts`): term lists with exceptions, checked against meal names and ingredient lines. Used by the generator, ranking, AI plan guard, plan flags and food parsing.
* **Plan generator** (`src/lib/suggest/generate-plan.ts`): deterministic, seeded; builds meals from the meal bank (`src/lib/suggest/meal-bank.ts`), whose ingredients all come from the reference food table, and scales each meal to its slot share of the day.

## Multi-user model

Every user-owned table has `user_id` with an RLS policy `user_id = auth.uid()`. Shared catalog tables (`food_items`, `ingredients`) allow reading rows with `owner_id is null`. Onboarding collects goal, weights, targets, preferences and timezone, then offers: import your plan, start from the bundled sample Mediterranean plan, or build one manually.

## Security & privacy

* Supabase Auth sessions in HTTP-only cookies, refreshed in `src/proxy.ts`.
* RLS on every table; private Storage buckets with per-user folder policies.
* zod validation on every API input; per-user fixed-window rate limits (`rate_limits` table) on AI and import endpoints.
* Location (Phase 3) is requested only when the user opens *Find Food Near Me*; coordinates are used for the request and not stored unless `location_history_opt_in`. Only coordinates and a cuisine/keyword go to Google — never health data.
* Health screening is stored in its own owner-only table and never sent to AI or third parties.
* Data export (`GET /api/account/export`, JSON of every user table) and account deletion (`DELETE /api/account`, cascades from `auth.users`).

## Roadmap status

* **Phase 1 (this build):** auth, onboarding & preferences, meal plan import (PDF/DOCX/XLSX/text/manual + AI), review & approval, daily dashboard, meal tracking (eat, undo, portion & ingredient-level, skip, reschedule, move, replace from plan/favorites/manual), weekly calendar, favorites, food history, data export/deletion.
* **Phase 2 (done):** health screening and safe-target rules, target calculator, allergens as hard exclusions, plan generator and library, natural-language and photo logging, context-aware replacements, adjustment engine with side-by-side review, assistant with tool calling and confirm-before-change, USDA and Open Food Facts lookups.
* **Phase 3:** Find Food Near Me (Google Places), menu-item recommendations with sources and confidence.
* **Phase 4:** progress charts, grocery lists, weekly reports, notifications, barcode and photo logging.
