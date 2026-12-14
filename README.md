# MyMeal Compass

**Your meal plan, adapted to your real day.**

MyMeal Compass is a mobile-first, installable web app (PWA) for meal planning, nutrition tracking and sustainable weight management. Most calorie trackers start from a blank food diary. This one starts from the **weekly meal plan you already follow**, tracks what you **actually eat** against it, and helps you decide **what to eat next** when the day doesn't go to plan.

It is a multi-user app: anyone can sign up, import their own plan, and set their own targets and preferences. Every user's data is private to their account and isolated in the database with row-level security.

<p align="center">
  <img src="docs/screenshots/13-desktop-dark.png" alt="Today dashboard on desktop, dark mode" width="760">
</p>

**Live at [mymealcompass.mingly.ai](https://mymealcompass.mingly.ai/).**

### What's new
- **Plans that fit your tastes.** Created plans leave out cuisines you don't like, include every must-have food at least once a week, favour the cooking methods you prefer and never use the ones you avoid. [More](#plan-generator-and-plan-library-)
- **Plan start dates and weekly repeat.** Choose when a plan starts and whether it repeats, and schedule next week's plan while the current one keeps running. [More](#plan-schedule-)
- **Shop at a specific store.** The grocery list re-sorts into the usual sections at Trader Joe's, Whole Foods, Costco and eight other chains, with search links and Costco bulk packs. This is general store knowledge, not live stock or prices. [More](#grocery-list-)
- **Your own Meal Compass.** Once signed in, the header reads "*&lt;your first name&gt;*'s Meal Compass".
- **Google and Facebook sign-in**, and the app's AI features now run on the Claude API.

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
13. [API configuration](#api-configuration-claude-usda-google)
14. [Self-hosting on your own server](#self-hosting-on-your-own-server) · [Deploying to Vercel](#deploying-to-vercel)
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
| Unplanned meals | Record the excess | Describe it in plain words, and the rest of the day adapts |
| No plan yet | Start from a blank diary | Generate a 7-day plan sized to your targets, tastes and allergies |
| Safety | Any target accepted | Health screening, calorie floors and a weekly pace cap |
| Eating out | Search individual foods | Real nearby places, with dishes sized to what's left of your day |
| Groceries | A separate app | Shopping list from your plan, sorted for the store you shop at |
| Tone | Streaks and red numbers | Occasional deviations are normal. Nothing suggests skipping meals or compensating |

---

## Features

Status key: ✅ available now · 🧪 partial (works, more coming) · 🗓️ planned for a later phase.

### Accounts and onboarding ✅
- Email + password sign-up, password sign-in, a one-time magic link, or **Continue with Google / Facebook** when those providers are turned on (Supabase Auth). New accounts from Google or Facebook take their name from the provider profile.
- Once signed in, the header is personalised: **"Ana's Meal Compass"** (your first name; plain "MyMeal Compass" when no name is set).
- A 6-step onboarding wizard for any user: about you (including activity level and birth year; the app is for adults 18+), health and safety, a starting preset, daily targets with a suggested starting point, food preferences and allergies, and how to start (create a plan for me, import your own, use the sample Mediterranean plan, or add meals yourself).
- Presets: **Mediterranean weight loss** (about 1,750 kcal, 115–130 g protein, Greek/Turkish/Mediterranean preferences and exclusions), **Balanced high protein**, and **Start from scratch**.

### Health and safety ✅
- A short **health screening**: pregnant or breastfeeding, history of an eating disorder, diabetes, glucose-lowering medication, kidney disease, GLP-1 medication, and whether a clinician supervises your plan. Plus a disclaimer you accept once.
- **Calorie floors:** about 1,500 kcal for men and 1,200 kcal for women and others. Targets below the floor are blocked unless you say a clinician supervises your plan.
- **Pace cap:** a target that would lose more than about 1 % of body weight a week needs a clear acknowledgement before it is saved.
- Extra care rules: no deficit suggested during pregnancy or breastfeeding; a gentler deficit and no proactive "eat less" nudges after an eating disorder history; lower protein with kidney disease; smaller cuts and a reminder about steady meals with diabetes.
- Screening answers are stored privately and **never sent to AI or other services**. AI prompts only receive neutral rules such as "don't suggest meals under N kcal".
- Edit the screening any time in **Settings → Health & safety**.

### Target calculator ✅
- Suggests daily calories from **Mifflin-St Jeor** resting energy × your activity level, minus a moderate deficit (up to 500 kcal, about 0.75 % of body weight a week), clamped to the calorie floor.
- Suggests a protein range per kg of reference weight (adjusted for BMI ≥ 30, GLP-1 medication and kidney disease).
- Shows the working step by step, and the expected weekly pace. Nothing changes until you press **Use these numbers**.

### Settings and profile ✅
- Name, units (US lb/in or metric kg/cm, converted automatically), time zone, main goal, starting/goal weight, height, sex, birth year, activity level, light/dark/system theme.
- **Nutrition targets:** daily calories and a protein range. Targets are versioned by date, so past days keep the targets they were planned with. Targets never change automatically.
- **Allergies** (peanuts, tree nuts, dairy, eggs, fish, shellfish, wheat, gluten, soy, sesame) are **hard exclusions**, separate from dislikes. Every generated plan, suggestion, AI idea and assistant answer is checked against them by code, and meals in your own plan that contain one are flagged.
- **Food preferences:** favourite cuisines, **cuisines you don't like**, foods you enjoy, **must-have foods**, ingredients to never suggest, cooking methods you prefer and avoid, egg styles, usual meal times and free-text notes. Set them in onboarding or **Settings → Food preferences**.
- **Your data:** export everything as JSON, sign out, or permanently delete the account and all files.

### Plan generator and plan library ✅
- **Create a plan for me:** pick a style (Mediterranean week, High-protein everyday, Pescatarian, Vegetarian, Plant-based, Quick and simple) and get 7 days × 4 meals sized to your calorie and protein targets.
- The **standard generator** builds meals only from a built-in bank of recipes made of USDA reference foods, so every number is computed by code. It respects allergies, "never suggest" ingredients and the diet, avoids repeating a meal on consecutive days, and reports any slot it couldn't fill.
- **Your tastes shape the week:**
  - Disliked cuisines are left out (unless nothing else fits a slot).
  - Every must-have food appears at least once in the week, or the app says why it couldn't.
  - Preferred cooking methods are favoured and avoided ones are never used. Free text is mapped onto common methods (so "no deep frying" works), and a method you don't list is allowed.
- With Claude configured, an **AI mode** writes more varied recipes under the same rules. Its meals are re-checked for allergens and avoided cooking methods (any hit is swapped for a bank meal) and validated like an import.
- **Shuffle** gives a different week. Either way, the plan lands on the same review screen as an import, so you can edit it before approving.

### Plan schedule ✅
- Every plan has a **start date** (today by default) and a **Repeat every week** setting (on by default).
- The plan in effect on a day is the one with the latest start date on or before it, so you can **schedule next week's plan** while the current one keeps running until the day before.
- A plan that doesn't repeat runs for 7 days from its start date, then stops.
- Set it when you approve an import, from **Make active**, or with **Change schedule** on My meal plans and the plan page. Days you've already logged keep what you recorded.

### Meal plan import ✅
- Upload **PDF, Word (.docx), Excel (.xlsx), text/CSV, or an image**, paste text, or enter a plan by hand.
- Extracts days, meal slots, dish names, ingredients, quantities, units, calories, protein, carbs, fat, preparation notes and printed totals.
- A deterministic table reader handles common layouts with no AI at all. It reads the bundled sample plan exactly: all 28 meals, every printed daily total matched.
- When the layout isn't recognised (or for images and scanned PDFs), Claude reads the document with structured outputs if an API key is configured.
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
  - **Find nearby alternative:** opens Find Food Near Me for that meal.
  - **Skip meal** and **Unskip**.
  - **Reschedule:** change the time, or move the meal to another day or slot.
  - **Edit today's plan:** change serving size (0.5×, 0.75×, 1.25×, custom) or swap individual ingredients for this day only.
  - **Save favorite.**
- **Log unplanned meal:** describe it in plain words ("two slices of pepperoni pizza and a small Coke"), or take a photo when AI is configured. Each item gets an estimate with its source, assumption and a **confidence** badge, and you can correct any value before saving. Or enter the numbers yourself. Mark whether it replaced a planned meal or was eaten in addition.
- **Replace meal → Suggestions:** tell it where you are (home, work, traveling, restaurant, grocery store, takeout) and add a note if you like. It offers at least three options sized to what's left of your day: meals from your plan (resized), favorites, ideas from the built-in recipe bank, and AI ideas when configured. Each shows calories, protein, fit, confidence and, away from home, what to look for (never a made-up business). Allergens are filtered out first.
- **Adjust today's plan:** after an unplanned meal or a bigger portion, the app proposes slightly smaller portions for meals you haven't eaten yet, side by side (target, as planned, with changes). Flexible foods shrink first, protein is protected, nothing goes below your calorie floor, eaten meals and your weekly plan never change, and a meal is resized at most once a day. Accept all, accept some, recalculate, or keep your plan. If you'd still be over, it says that's fine; it never suggests skipping meals or exercising to compensate.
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
- **Progress:** see [Progress and reports](#progress-and-reports).

### Progress and reports ✅
- **Charts** for a week, month, 3 months, 6 months or a year: weight with its 7-day rolling average and goal line, weekly change, calories eaten vs planned vs target, protein against your target range, plan adherence and unplanned entries, plus steps, exercise, water and sleep. Long ranges are grouped by week.
- Averages count **only the days you logged**: an unlogged day is unknown, not a zero-calorie day, and doesn't lower your adherence.
- **Daily check-in:** steps, exercise, water, sleep, waist and body fat, for any past day. **Progress photos** go to private storage and are shown with short-lived signed links.
- **Weekly reports:** numbers computed by code (averages, days near target, protein days, adherence, weight trend, most-eaten foods), then kind, practical notes on what went well, what to look at, and ideas for next week. With Claude configured a short narrative is written from those numbers only; without it, a rule-based summary is used. Reports never suggest skipping meals or exercising food off, and they never change your targets.

### Reminders ✅
- Optional push notifications for each meal (at the time or 15/30 minutes before), an evening logging check-in, weigh-ins on the days you choose, a weekly grocery nudge, the weekly report and a prep-for-tomorrow heads-up, with quiet hours.
- Off by default. Each reminder is sent at most once a day and **skipped when it no longer applies** (the meal is already logged, you've already weighed in). The wording is gentle: no "you forgot", no streaks to lose.
- Works on Android, desktop browsers, and iPhone/iPad (iOS 16.4+) once the app is added to the Home Screen.

### Barcodes, photos and Apple Health ✅
- **Barcode scanning** in **Log unplanned meal → Barcode**: uses the camera (the browser's built-in detector, or a fallback reader on Safari and Firefox), or type the number. The product comes from Open Food Facts; pick servings or grams and log it.
- **Food photos:** **Describe it → photo** estimates the items in a picture with AI, shows confidence, and lets you edit before saving (needs `ANTHROPIC_API_KEY`).
- **Apple Health:** web apps can't read HealthKit directly, so **Settings → Apple Health** creates a personal sync token for an Apple Shortcut that sends the samples you choose (weight, body fat, waist, steps, exercise minutes, water, sleep). See [docs/APPLE_HEALTH.md](docs/APPLE_HEALTH.md). On other devices, use the daily check-in.

### Grocery list ✅
- Generated from the meals still ahead of you this week, and updated when you move, replace or edit meals.
- Identical ingredients are combined across meals and units, grouped by aisle (meat and poultry, seafood, dairy and eggs, vegetables, fruits, grains/bread/potatoes, nuts, oils and seasonings, other).
- Shows US and metric amounts, scales by the number of people eating, and lets you tick off items or mark them as already at home. Ticks and the number of people are saved to your account, so the list is the same on your phone and laptop.
- **Shop at a specific store:** pick Trader Joe's, Whole Foods, Costco, Kroger, Safeway, Walmart, Target, ALDI, Sprouts, Publix or H-E-B. The list is re-sorted into that chain's usual sections in walking order, each item gets a search link on the chain's site (Amazon for Whole Foods), and Costco shows typical bulk pack sizes and how many to buy. With Claude configured, each item also gets a typical product to look for (house brand first), a regular or bulk pack size, and a flag with a swap when the chain usually doesn't carry it. None of these chains has a public product API, so this is general knowledge, not live stock or prices, and the screen says so. Matches are cached per week and store until the list changes.

### Nutrition assistant ✅
- A chat that answers from **your own data** through tools: today's meals and totals, the week, your preferences, food estimates, replacement suggestions and adjustments.
- It can **propose** a change (log food, replace a meal, adjust the day, skip or restore a meal), but nothing happens until you tap **Confirm**. Each proposal can be applied once.
- With Claude configured it uses tool use; without it, a built-in rule-based assistant handles the common requests ("I had 2 eggs and toast", "what can I have for dinner at a restaurant?", "I went over, adjust my day", "how's my week?").
- It is not medical advice, and it never suggests skipping meals, extreme restriction or compensatory exercise.

### Food lookups ✅
- A built-in table of about 90 common foods with USDA reference values, plus **USDA FoodData Central** (with a key) and **Open Food Facts** search and barcode lookup.

### Find Food Near Me ✅
- Open **Explore**, or tap **Find nearby alternative** on a meal. It asks for your location only when you tap **Use my current location**; or type an address, ZIP code or neighbourhood.
- Searches **real businesses from Google Places**: Mediterranean, Greek and Turkish restaurants, healthy fast-casual, any restaurant, grocery stores, supermarkets, delis and takeout.
- For each place: name, address, distance, travel time (Google's route, or a labelled estimate), open now and weekly hours, price level or range, rating, website/menu link, Google Maps link, phone and **Directions**. Anything Google doesn't provide says "unavailable"; nothing is filled in.
- **What to order**, always labelled by where it comes from:
  - **Published nutrition:** items from the real menu with nutrition the business publishes (shown first).
  - **On the menu · estimated:** items from the real menu, either pasted by you (from the website or a photo of the board) or looked up online with AI, where every item must link to its source page. Calories and protein are estimated and labelled.
  - **Typical dish · not confirmed:** a common dish at that kind of place, built from USDA reference foods and clearly marked as not confirmed on this menu, with no price.
- Each option shows calories, protein, fit against the meal's budget, suggested ordering changes (dressing on the side, half the rice, grilled not fried), source and confidence.
- **Filters:** distance, walking or driving, price, rating, open now, vegetarian options, maximum calories and minimum protein. Allergies and "never suggest" foods are always filtered out.
- **Use instead** replaces the chosen planned meal for that day (or logs it as an extra meal), records the choice, and the rest of the day is recalculated, with the Adjust banner if needed.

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

| Plan start date and repeat | Food preferences | Progress |
| --- | --- | --- |
| <img src="docs/screenshots/15-plan-schedule.png" width="230" alt="Make active sheet with start date and repeat every week"> | <img src="docs/screenshots/16-food-preferences.png" width="230" alt="Food preferences with disliked cuisines and must-have foods"> | <img src="docs/screenshots/12-progress.png" width="230" alt="Progress"> |

| Shopping at Costco | Landing page |
| --- | --- |
| <img src="docs/screenshots/17-store-costco.png" width="460" alt="Grocery list sorted into Costco sections with typical bulk packs"> | <img src="docs/screenshots/14-landing.png" width="460" alt="Landing page"> |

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

AI is used to understand documents, food descriptions and photos, and to suggest ideas. Its output is always schema-validated and re-totalled by code. The app never relies on AI arithmetic.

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
| AI | Claude API (`@anthropic-ai/sdk`) with structured outputs (`betaZodOutputFormat`), vision, PDF input, tool use and web search |
| Documents | `unpdf` (PDF), `mammoth` (DOCX), `exceljs` (XLSX) |
| Charts | Recharts |
| Reminders | Web Push (`web-push`, VAPID) and the service worker |
| Barcodes | `BarcodeDetector`, with `@zxing/browser` as a fallback |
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

Defined in [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql), [`0003_phase2.sql`](supabase/migrations/0003_phase2.sql) and [`0004_phase4.sql`](supabase/migrations/0004_phase4.sql).

| Table | Purpose |
| --- | --- |
| `profiles` | One row per user: name, time zone, units, goal, starting/goal weight, height, sex, birth year, activity level, theme |
| `user_preferences` | Allergies, cuisines, liked foods, exclusions, cooking methods, egg styles, meal times, notifications |
| `nutrition_targets` | Calories and protein range, versioned by `effective_from` date |
| `food_items` | Nutrition per 100 g with source and confidence (shared catalog or user-owned) |
| `ingredients` | Canonical ingredient names and grocery category |
| `meal_plan_imports` | Uploaded file path, raw text, extraction, validation, extractor, status |
| `meal_plan_templates` | Saved weekly plans; one active per user |
| `meals` / `meal_ingredients` | Template meals by weekday and slot, with ingredient lines and printed totals |
| `daily_meal_plans` | Snapshot of a day: local date, time zone, template, targets, customized flag |
| `daily_meals` / `daily_meal_ingredients` | That day's meals (planned values), status, origin, replacement link |
| `consumption_logs` / `consumption_log_items` | What was actually eaten, per meal and per ingredient; revision and void fields |
| `meal_replacements` | Suggestions offered and the option chosen |
| `health_screening` | Private safety answers and disclaimer acceptance (never sent to AI) |
| `meal_adjustments` | Append-only audit trail of every change |
| `weight_measurements`, `body_measurements`, `activity_logs` | Progress tracking, with a `source` (`manual` or `apple_health`) |
| `grocery_lists` | Per-week ticks (`checks`), number of people and cached store matches (`store_matches`), synced across devices |
| `weekly_reports` | Computed metrics, observations and narrative for each week |
| `push_subscriptions` | Browser push endpoints for the user's devices |
| `notification_log` | One row per reminder sent (user, kind, local date), so nothing is sent twice |
| `health_sync_tokens` | Apple Health sync tokens (only a SHA-256 hash is stored) |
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
│   │   ├── auth/callback/         Supabase email-link and Google/Facebook sign-in landing
│   │   ├── login/, offline/       public pages
│   │   ├── manifest.ts            PWA manifest
│   │   └── page.tsx               landing page
│   ├── components/
│   │   ├── ui/                    button, card, sheet, input, chips, toast, rings, states
│   │   ├── meals/                 meal card, sheets (portion, replace, reschedule, serving, unplanned)
│   │   ├── today/, plan/, import/, settings/, progress/, grocery/, assistant/, explore/, app/
│   ├── data/                      presets, sample plan JSON
│   ├── lib/
│   │   ├── nutrition/             pure engine, safety rules, allergens, adjustment engine + tests
│   │   ├── foods/                 reference foods, USDA and Open Food Facts lookups
│   │   ├── logging/               plain-language food parser
│   │   ├── suggest/               meal bank, plan generator, replacement ranking + tests
│   │   ├── assistant/             assistant tools, AI loop and rule-based fallback
│   │   ├── places/                Google Places client, labelled dev sample data, what-to-order logic + tests
│   │   ├── progress/              chart analytics and weekly report rules + tests
│   │   ├── notify/                reminder preferences and scheduling + tests
│   │   ├── health/                Apple Health sample parsing and units + tests
│   │   ├── import/                schema, heuristic parser, text extraction + tests
│   │   ├── ai/                    Claude client, plan extraction, food estimates, ideas, plan writing
│   │   ├── services/              database services
│   │   ├── db/client.ts           postgres.js + withUser()
│   │   ├── auth/, supabase/       session helpers
│   │   └── api.ts, env.ts, dates.ts, validators.ts
│   └── proxy.ts                   session refresh + auth redirect
├── Dockerfile                     production image (Next.js standalone)
├── deploy/                        self-hosting: docker-compose.yml, deploy.sh, Nginx site, scheduler
├── supabase/migrations/           0001_init.sql, 0002_storage.sql, 0003_phase2.sql, 0004_phase4.sql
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
| `ANTHROPIC_API_KEY` | No | No | Enables AI plan extraction from images and PDFs, AI food estimates and photos, AI replacement ideas, AI plan writing and the tool-calling assistant. Everything has a non-AI fallback. |
| `ANTHROPIC_MODEL` | No | No | Claude model. Default `claude-opus-5-5`; `claude-sonnet-5-5` is cheaper. |
| `USDA_FDC_API_KEY` | No | No | USDA FoodData Central search. Without it, the built-in reference table and Open Food Facts are used. |
| `GOOGLE_MAPS_API_KEY` | For Explore | No | Google Places API (New) for Find Food Near Me. Without it, Explore explains that it isn't set up. |
| `AUTH_PROVIDERS` | No | No | Sign-in buttons to show: `google`, `facebook` or `google,facebook`. Turn each provider on in Supabase first. Read at request time, so a restart is enough. |
| `PLACES_DEMO` | No | No | `1` shows clearly labelled sample places in local development (only with `AUTH_MODE=dev`, never in production). |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | For reminders | Yes | Web Push public key. Generate a pair with `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | For reminders | **No** | Web Push private key. Keep secret. |
| `VAPID_SUBJECT` | For reminders | No | Contact for push services, e.g. `mailto:you@example.com` or your site URL. |
| `CRON_SECRET` | For reminders and reports | **No** | Long random string. Scheduled jobs must send `Authorization: Bearer <CRON_SECRET>`. |

Only `NEXT_PUBLIC_*` variables are bundled into client code. Everything else is read in [`src/lib/env.ts`](src/lib/env.ts), which imports `server-only`.

---

## Database and migrations

| File | What it does | Where to run |
| --- | --- | --- |
| [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) | Enums, all tables and indexes, `updated_at` triggers, sign-up trigger (creates profile + preferences), RLS policies, grants | Supabase and local |
| [`supabase/migrations/0002_storage.sql`](supabase/migrations/0002_storage.sql) | Private buckets `meal-plan-uploads` and `progress-photos` (10 MB limit) with per-user folder policies | Supabase only |
| [`supabase/migrations/0003_phase2.sql`](supabase/migrations/0003_phase2.sql) | `health_screening` table (owner-only RLS), `profiles.activity_level`, `user_preferences.allergens`, the `generated` import source, `meal_plan_templates.library_id` | Supabase and local |
| [`supabase/migrations/0004_phase4.sql`](supabase/migrations/0004_phase4.sql) | Phase 4: `source` columns on progress tables, one body measurement per day, grocery `checks`, `push_subscriptions`, `notification_log`, `health_sync_tokens` (all owner-only RLS) | Supabase and local |
| [`scripts/local-db/supabase-stub.sql`](scripts/local-db/supabase-stub.sql) | Local stand-in for `auth.users`, `auth.uid()`, `anon`/`authenticated` roles | Local only, never on Supabase |

**Applying to Supabase:** either paste each file into the SQL editor in order, or with the Supabase CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

**Changing the schema:** add a new numbered file (`0005_…sql`). Don't edit migrations that have already run in production.

Important constraints enforced by the database:
- One active template per user (`one_active_template_per_user`).
- One daily plan per user per date.
- One non-voided consumption log per daily meal (`one_active_log_per_meal`).
- Targets between 800 and 6,000 kcal; protein max ≥ min.

---

## Supabase setup

1. **Create a project** at [supabase.com](https://supabase.com). Note the database password.
2. **Run the migrations** (`0001_init.sql`, `0002_storage.sql`, `0003_phase2.sql`, then `0004_phase4.sql`) as described above.
3. **Authentication → Providers:** keep Email enabled. Decide whether to require email confirmation (recommended for a public app).
4. **Authentication → URL configuration:**
   - Site URL: your production URL, for example `https://mymeal-compass.vercel.app`.
   - Redirect URLs: add `https://<your-domain>/auth/callback` and, for local testing with real auth, `http://localhost:3000/auth/callback`.
5. **Project Settings → API:** copy the Project URL, the anon key and the service role key.
6. **Project Settings → Database → Connection string:** copy the **Transaction pooler** URI (port 6543) into `DATABASE_URL`.
7. Leave `AUTH_MODE` unset. Restart the app.

The `on_auth_user_created` trigger creates the profile and preferences rows on sign-up. Onboarding fills them in.

---

## API configuration (Claude, USDA, Google)

### Claude (optional)
- Create a key at console.anthropic.com (**API Keys**, after adding billing) and set `ANTHROPIC_API_KEY`. Optionally set `ANTHROPIC_MODEL` (default `claude-opus-5-5`).
- Requests use server-side refusal fallback, so a request the main model declines is retried once on a fallback model chosen by Anthropic.
- Used for plan extraction, food estimates from text or photos ([`src/lib/ai/parse-food.ts`](src/lib/ai/parse-food.ts)), replacement ideas and plan writing ([`src/lib/ai/suggest.ts`](src/lib/ai/suggest.ts)), and the assistant ([`src/lib/assistant/run.ts`](src/lib/assistant/run.ts)) with tool use. AI items that match a reference food are re-calculated from reference values; AI totals are never trusted.
- What is sent: the food description or photo, your targets, cuisines, liked foods, "never suggest" list, allergies and neutral safety rules. Your health screening, weight history and account details are not sent.
- Used by [`src/lib/ai/extract-plan.ts`](src/lib/ai/extract-plan.ts) with structured outputs (photos go in as images, PDFs as documents, so scanned PDFs work too): the model must return data matching a strict schema, which is then validated again with zod and re-totalled by code.
- The prompt tells the model to copy values only when printed in the document, to mark anything else as an estimate, and never to compute totals.
- Without a key: PDFs, Word, Excel and text that use a clear table or bullet layout still import with the built-in reader; images and unusual layouts ask the user to paste text or enter the plan manually.

### USDA FoodData Central and Open Food Facts
- Get a free key at fdc.nal.usda.gov/api-key-signup and set `USDA_FDC_API_KEY` to add USDA search. Open Food Facts needs no key. Only the search text or barcode is sent, with a generic user agent and a 4-second timeout.

### Google Places / Maps
- In Google Cloud, enable **Places API (New)**, create an API key restricted to that API (and to your server, if you can), and set `GOOGLE_MAPS_API_KEY`. Billing must be enabled on the project.
- Calls are made server-side only ([`src/lib/places/google.ts`](src/lib/places/google.ts)) with Text Search, a field mask, `rankPreference: DISTANCE` and routing summaries for travel time. Typed addresses are resolved with the same API.
- What is sent: coordinates rounded to about 100 m (or the address you typed), the kind of place, and filters. Never health data, targets or preferences. Nothing about your location is stored. Results aren't cached.
- Directions and map links open Google Maps with the place's coordinates and id; no key is needed for those.
- AI menu lookup (optional, needs `ANTHROPIC_API_KEY` and a Google key) sends only the business's name, address and website to Claude with web search. Items whose source page isn't cited or on the business's own site are dropped.

### Google and Facebook sign-in (optional)
Sign-in uses Supabase OAuth. The buttons appear only for providers listed in `AUTH_PROVIDERS`. New accounts go through onboarding like email sign-ups, and the name comes from the provider profile ([`0005_oauth_names.sql`](supabase/migrations/0005_oauth_names.sql)). Only the name, email and account id are received; nothing is posted or shared back.

The redirect URI for both providers is your Supabase callback, `https://<project-ref>.supabase.co/auth/v1/callback` (copy it from **Authentication → Sign In / Providers** in Supabase). Supabase then returns to `https://<your-domain>/auth/callback`, which must be in **Authentication → URL Configuration → Redirect URLs**.

- **Google:** in Google Cloud, open **Google Auth Platform**. Set up **Branding** (app name, support email, home page, privacy policy `https://<your-domain>/privacy`, authorized domains `<your-domain>` and `supabase.co`), set **Audience** to External and publish it, then under **Clients** create a **Web application** client with JavaScript origin `https://<your-domain>` and the redirect URI above. Paste the client ID and secret into Supabase's **Google** provider.
- **Facebook:** at developers.facebook.com create an app with the use case **Authenticate and request data from users with Facebook Login**. Under the use case, make sure `email` and `public_profile` are added, and in **Facebook Login → Settings** add the redirect URI above. In **App settings → Basic** set the privacy policy and data deletion URLs (`https://<your-domain>/privacy` and `https://<your-domain>/privacy#delete`), an icon and a category, then publish the app. Paste the App ID and App Secret into Supabase's **Facebook** provider.
- Then set `AUTH_PROVIDERS=google,facebook` and restart the app.

---

## Self-hosting on your own server

Runs the app in Docker on any Linux server (tested for Ubuntu 24.04 with Docker), behind the Nginx you already have, with a **hosted Supabase** project for the database, sign-in and file storage. Everything is in [`deploy/`](deploy):

| File | What it is |
| --- | --- |
| [`Dockerfile`](Dockerfile) | Production image: Next.js standalone server, runs as a non-root user, health check on `/api/health` |
| [`deploy/docker-compose.yml`](deploy/docker-compose.yml) | `app` (listens on `127.0.0.1:3710` only) and `scheduler` |
| [`deploy/scheduler/`](deploy/scheduler) | Calls `/api/cron/notifications` every 15 minutes and `/api/cron/reports` on Mondays 06:00 UTC, backs up the database nightly at 03:30 UTC, and applies migrations |
| [`deploy/nginx.conf.example`](deploy/nginx.conf.example) | Nginx site for the domain (certbot adds HTTPS) |
| [`deploy/deploy.sh`](deploy/deploy.sh) | `init`, `nginx`, `migrate`, deploy, `backup`, `logs`, `status`, `restart`, `stop` |
| [`deploy/.env.example`](deploy/.env.example) | Settings template; `init` copies it to `deploy/.env` (git-ignored, chmod 600) |

Resource use: about 50–300 MB of RAM for the app and a few MB for the scheduler while running (memory limits are 640 MB and 128 MB). **Building** the image needs about 1.5 GB of RAM for a few minutes and about 2 GB of disk.

### 1. DNS

Add an **A record** for the subdomain (for example `mymealcompass` in `mingly.ai`) pointing to the server's IPv4 address. If you also add an **AAAA** record, it must point to the server's IPv6 address. Check with `dig +short mymealcompass.mingly.ai`.

### 2. Prepare the server (once)

```bash
# A 2 GB swap file, so the build can't push other services out of memory (skip if `swapon --show` lists one)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Certbot for the HTTPS certificate
sudo apt update && sudo apt install -y certbot python3-certbot-nginx git

# Get the code. The repository is private: use a GitHub fine-grained token with read-only
# "Contents" access to this repository as the password, or add a deploy key.
sudo mkdir -p /opt && cd /opt
git clone https://github.com/EcSky19/mymeal-compass.git
cd mymeal-compass
```

### 3. Create the Supabase project

1. At [supabase.com](https://supabase.com), create a project (pick the region nearest the server, e.g. Central EU for Hetzner Germany/Finland) and save the database password.
2. **Project Settings → API:** copy the Project URL, the `anon` key and the `service_role` key.
3. **Connect** (top bar) → connection strings: copy the **Transaction pooler** URI (port 6543) and the **Session pooler** URI (port 5432), and put your database password into both.
4. **Authentication → URL Configuration:** Site URL `https://mymealcompass.mingly.ai`; Redirect URLs `https://mymealcompass.mingly.ai/auth/callback`.
5. **Authentication → Emails → SMTP settings:** Supabase's built-in email only sends a few messages an hour. For real users, add your own SMTP (Resend, Postmark, Amazon SES, Brevo...).

### 4. Configure

```bash
./deploy/deploy.sh init mymealcompass.mingly.ai
nano deploy/.env
```

`init` creates `deploy/.env` with a random `CRON_SECRET` and push-notification keys, and checks RAM, swap, disk and the port. Paste in:

| Setting | From |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Step 3.2 |
| `DATABASE_URL` | Transaction pooler URI (6543) |
| `BACKUP_DATABASE_URL` | Session pooler URI (5432); leave empty to turn off backups |
| `ANTHROPIC_API_KEY`, `USDA_FDC_API_KEY`, `GOOGLE_MAPS_API_KEY` | Optional, see [API configuration](#api-configuration-claude-usda-google) |
| `APP_PORT` | Default `3710`; change it if another service uses that port |

### 5. Create the database tables

```bash
./deploy/deploy.sh migrate
```

This applies `supabase/migrations/0001…0004` in order, each in one transaction, and records them in `public._mmc_migrations`, so running it again only applies new files. If you already ran some files in the Supabase SQL editor, record them instead of running them again: `./deploy/deploy.sh migrate --mark 0001_init.sql`.

### 6. Start the app

```bash
./deploy/deploy.sh --no-pull
```

It builds the images (a few minutes the first time), starts them, and waits until the health check passes. `curl -s http://127.0.0.1:3710/api/health` should print `{"ok":true}`.

### 7. Nginx and HTTPS

```bash
./deploy/deploy.sh nginx
```

This writes `/etc/nginx/sites-available/<domain>` from [`deploy/nginx.conf.example`](deploy/nginx.conf.example) (proxy to `127.0.0.1:3710`, 12 MB uploads, `/api/cron/` hidden from the internet), enables it, checks the config with `nginx -t`, reloads Nginx without touching your other sites, and runs `certbot --nginx -d <domain> --redirect` for the certificate and automatic renewal. Then open `https://mymealcompass.mingly.ai` and create an account.

### Everyday operations

| Task | Command |
| --- | --- |
| Deploy the latest `main` | `./deploy/deploy.sh` (pull, rebuild, restart, health check) |
| New migration after an update | `./deploy/deploy.sh migrate` |
| Logs | `./deploy/deploy.sh logs app` or `logs scheduler` |
| Status | `./deploy/deploy.sh status` |
| Run reminders or reports now | `./deploy/deploy.sh run-job notifications` / `run-job reports` |
| Back up now | `./deploy/deploy.sh backup` |
| Roll back | `git checkout <previous-commit> && ./deploy/deploy.sh --no-pull` |

**Backups** are written to `deploy/backups/db-<date>.dump` (the `public` and `auth` schemas, custom format) and kept for `BACKUP_KEEP_DAYS` (14). Uploaded files stay in Supabase Storage. Copy the folder off the server now and then (for example to a Hetzner Storage Box). To restore into a fresh Supabase project, run the migrations there first, then load the data with triggers paused (the approach in Supabase's migration guide): `PGOPTIONS="-c session_replication_role=replica" pg_restore --data-only --no-owner -d "<session pooler URL>" deploy/backups/db-<date>.dump`. The backup itself was tested here; this restore command wasn't tested against Supabase, so try it on a spare project before you need it.

---

## Deploying to Vercel

1. Push the repository to GitHub (already done for this repo).
2. In Vercel, **Add New → Project** and import `mymeal-compass`. The framework is detected as Next.js; no build settings need changing.
3. Add the environment variables from the table above for **Production** (and **Preview** if you want preview deployments to work against a separate Supabase project).
4. Deploy.
5. Add the deployment URL to Supabase's Site URL and redirect URLs (see [Supabase setup](#supabase-setup)).
6. Optional: add a custom domain in Vercel and update the Supabase URLs to match.

### Scheduled jobs (reminders and weekly reports)

Two endpoints do the background work. Both need `CRON_SECRET` and answer `401` without it.

| Endpoint | How often | What it does |
| --- | --- | --- |
| `GET /api/cron/notifications` | Every 15 minutes | Sends the reminders that are due in each user's own time zone (needs the VAPID keys) |
| `GET /api/cron/reports` | Once a week, e.g. Monday 06:00 UTC | Prepares last week's report for everyone who logged food |

- **Vercel Pro:** add a `vercel.json` with `"crons": [{ "path": "/api/cron/notifications", "schedule": "*/15 * * * *" }, { "path": "/api/cron/reports", "schedule": "0 6 * * 1" }]`. Vercel sends `CRON_SECRET` automatically.
- **Vercel Hobby** only runs crons once a day, which is enough for reports but not reminders. Use any external scheduler (cron-job.org, GitHub Actions, a server's crontab) to call the notifications URL every 15 minutes with the header `Authorization: Bearer <CRON_SECRET>`.
- **Self-hosting with [`deploy/`](#self-hosting-on-your-own-server):** the `scheduler` container already runs both jobs.
- Without a scheduler the app still works: reports can be prepared from the Reports page, and reminders just don't fire.

**Checklist before sharing publicly**
- [ ] `AUTH_MODE` is **not** set in production.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is set only as a server environment variable.
- [ ] All four migrations have run.
- [ ] If you want reminders: VAPID keys, `CRON_SECRET` and a 15-minute scheduler are set up.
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
| `POST` | `/api/onboarding` | Save profile, screening, targets, preferences, first weight, and optionally add the sample plan. Targets are checked against the safety rules (`422` blocked, `409 needs_acknowledgement`) |
| `PUT` | `/api/profile` | Update profile |
| `PUT` | `/api/preferences` | Update food preferences |
| `PUT` | `/api/targets` | Set targets from today onward: `{ targets, acknowledged }`. Same safety checks as onboarding |
| `GET`/`PUT` | `/api/safety` | Your screening, suggested targets and any issues with the current ones / save the screening |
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
| `GET` | `/api/day/{date}/adjustment` | The proposed adjustment for the rest of the day (nothing is changed) |
| `POST` | `/api/day/{date}/replacements` | `{ meal_id, context, note? }` → at least 3 ranked options and a `suggestion_id` |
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
| `replace` | `meal_id`, `source`, `name`, `lines`, optional `instructions`, `suggestion_id`, `option_id`, `nearby` | Replace with another meal; records which suggestion or nearby option was chosen (place name and source only) |
| `revert_replace` | `meal_id` (the replacement) | Restore the original |
| `log_unplanned` | `description`, `kcal`, `protein_g`, `carbs_g`, `fat_g`, optional `replaces_meal_id`, `items` | Log unplanned food. With `items`, totals are computed from them |
| `adjust_day` | `meal_ids` | Apply the current adjustment proposal to the chosen meals (day only) |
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
| `GET` | `/api/plans/library` | Plan styles and whether AI mode is available |
| `POST` | `/api/plans/generate` | `{ style, mode: "standard" \| "ai", seed? }` → a generated plan in the review queue |
| `DELETE` | `/api/imports/{id}` | Discard an import |

### Other
| Method | Path | Description |
| --- | --- | --- |
| `GET`/`POST` | `/api/favorites` | List, or save from `{ daily_meal_id }` / `{ template_meal_id }` |
| `DELETE` | `/api/favorites/{id}` | Remove a favorite |
| `GET` | `/api/history?from=&to=` | Logged food and daily totals for a date range |
| `POST` | `/api/log/parse` | `{ text?, image_data_url? }` → items with estimates, confidence and allergen warnings |
| `GET` | `/api/foods/search?q=` | Reference, USDA and Open Food Facts results |
| `GET` | `/api/foods/barcode/{code}` | Open Food Facts product lookup (`404` not found, `503` service unreachable) |
| `GET` | `/api/progress?range=week\|month\|3m\|6m\|year` | Chart series and summaries (weight, nutrition, adherence, activity, body) |
| `GET`/`PUT` | `/api/progress/checkin?date=` | Daily check-in: steps, exercise, water, sleep, waist, body fat, notes. Fields you leave out are kept |
| `GET`/`POST` | `/api/progress/photos` | Signed links to progress photos / upload one (multipart, 8 MB, JPEG/PNG/WebP/HEIC) |
| `GET`/`POST` | `/api/reports` | List weekly reports / `{ week }` prepare or refresh one |
| `GET`/`PUT` | `/api/notifications` | Reminder settings, subscribed device count, whether push is available |
| `POST`/`DELETE` | `/api/push/subscribe` | Register this browser's push subscription / remove it |
| `POST` | `/api/push/test` | Send a test notification to your devices |
| `GET`/`PUT` | `/api/grocery/{week}` | Ticks and number of people for a week's list |
| `GET`/`POST` | `/api/integrations/health/tokens` | List / create an Apple Health sync token (shown once) |
| `DELETE` | `/api/integrations/health/tokens/{id}` | Revoke a token |
| `POST` | `/api/integrations/health` | `Authorization: Bearer <token>`, `{ samples: [{ type, value, unit?, date, id? }] }` (max 500, 60 calls/hour). See [docs/APPLE_HEALTH.md](docs/APPLE_HEALTH.md) |
| `GET` | `/api/health` | `{ ok: true }` when the app and database are up (no user data) |
| `GET` | `/api/cron/notifications`, `/api/cron/reports` | Scheduled jobs (`Authorization: Bearer <CRON_SECRET>`) |
| `GET`/`POST` | `/api/assistant` | Load a conversation / send a message |
| `GET` | `/api/places/status` | Whether Places is configured (`google`, `demo` or `off`) and whether AI menu lookup is available |
| `POST` | `/api/places/search` | `{ location?: {lat,lng}, query?, category, radius_m, travel_mode, open_now, max_price, min_rating, vegetarian, max_kcal, min_protein_g, date?, meal_id? }` → places with typical options sized to the meal |
| `POST` | `/api/places/menu` | `{ place, text? \| lookup: true, date?, meal_id?, … }` → menu-based options with source and confidence |
| `POST` | `/api/assistant/actions` | `{ message_id, action_id, decision: "confirm" \| "dismiss" }` |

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

**Unit tests (130)** cover:
- Portion parsing (fractions, ranges, plurals) and unit conversion.
- Nutrient sums, unknown macros, and portion scaling: 5 oz planned, 3 oz eaten → calories and protein recalculated; grams vs ounces; larger portions.
- Meal completion: full, partial, deselected ingredients, larger-than-planned, nothing eaten.
- Editing a completed meal updates the same log (no duplicates); undo; complete again after undo; unskip.
- Replacement meals: original kept, logging the replacement, refusing to replace a logged meal, revert voids the replacement's log.
- Unplanned meals in addition to, or instead of, a planned meal.
- Day summary using the spec's example (500 + 850 kcal eaten → 400 kcal remaining).
- Import of the sample PDF: 28 meals, every printed meal and day total matched, discrepancies detected.
- Grocery aggregation across units and people.
- Safety: Mifflin-St Jeor values, suggested targets, calorie floors, under-18 block, pace cap, pregnancy and kidney rules, condition-neutral AI rules, weight-trend warnings.
- Allergen and exclusion matching (plurals, "peanut butter" is not dairy).
- The adjustment engine: protein protected, friendly rounding that never goes below the minimum, calorie floor, eaten meals untouched, no repeat shrinking, compassionate messages.
- Plain-language parsing ("two slices of pepperoni pizza and a small Coke", "half a cup of rice", "150g grilled chicken").
- The plan generator for every style: within 10 % of target, no allergens or off-diet foods, no back-to-back repeats.
- Replacement ranking: at least 3 options in every context, allergen filtering, budget scaling.
- Progress analytics: last weigh-in per day, the 7-day rolling average, week-over-week change, averages and adherence over logged days only, weekly buckets for long ranges, loss and progress toward goal.
- Weekly reports: metrics, kind wording with no blame words, no suggestions to skip meals or exercise, an empty week, and gentle mode.
- Reminders: off by default, timing and lead time, skipping meals already logged and reminders already sent, weigh-in days, quiet hours across midnight, gentle wording, and local time in the user's zone.
- Apple Health samples: date formats from Shortcuts, unit conversion (lb, inches, litres, minutes, fractions for body fat), implausible and future values rejected.
- Find Food Near Me: distance, coordinate rounding, travel estimates, filters, Google response normalisation (unknown fields stay empty, unsafe links dropped), typical dishes labelled as not confirmed and never priced, menu ranking with published nutrition first, pasted-menu parsing, ordering tips, and the AI menu lookup dropping items without a cited source.

**Integration tests (18)** run the services on PostgreSQL as two users and check day materialization, complete → partial edit → undo with the audit trail, replacement and revert without touching the template, moving meals across days, data export, RLS isolation, refusing unsafe onboarding targets, describe-and-log followed by adjusting the day (once), choosing a suggested replacement, assistant proposals that change nothing until confirmed (and only once, and only by their owner), generating a plan into the review queue, Find Food Near Me end to end (search, pasted menu, replacing a meal, and checking that no location is stored), daily check-ins merging fields, analytics for every range, preparing and refreshing a weekly report, reminder settings with a meal reminder from the real day, Apple Health sync with a hashed token (de-duplicated weights, revoking, another user can't revoke), and grocery ticks per user.

During development the app was also exercised end to end in Chrome (16 Phase 1 flows, 13 Phase 2 flows: screening, target helper, allergy picker, plan library → review → approve, describe-it logging, adjust sheet, restaurant suggestions, assistant confirm, settings; 8 Phase 3 flows with sample places: open from a meal card, current location, categories and filters, ZIP search, paste a menu, replace the meal, see it on Today, assistant pointer; and 11 Phase 4 flows: every chart range, check-in, weekly report, reminder settings, Apple Health token and a Shortcut-style upload, grocery ticks syncing to a second browser, barcode entry) with no console errors other than the expected Open Food Facts error in the offline sandbox.

---

## Security and privacy

- **Authentication:** Supabase Auth, HTTP-only cookies refreshed in `src/proxy.ts`; the server verifies users with `auth.getUser()`.
- **Authorization:** RLS on every user table, applied to server queries via `withUser()`.
- **Secrets:** server-only modules; the service role key never reaches the browser.
- **Input validation:** zod on every route, size and type checks on uploads (10 MB), validated date and id parameters.
- **Rate limiting:** per-user windows stored in Postgres (place searches 40/hour; AI menu lookups 15/hour; imports 20/hour; food parsing 80/hour; suggestions 40/hour with AI; plan generation 10/hour with AI; assistant 60/hour with AI).
- **Health data:** screening answers live in their own owner-only table and are never sent to AI or other services. AI receives only what a request needs (see [Claude](#claude-optional)).
- **Allergies:** enforced by code on every AI and non-AI suggestion, not left to the model.
- **Files:** private Storage buckets, stored under the user's own folder.
- **Location:** requested only when you tap **Use my current location** in Explore, or you type an address. Coordinates are rounded to about 100 m, used for that one request and never stored (no location history is kept). Only the location, the kind of place and filters go to Google.
- **Reminders:** off until you turn them on; each is recorded once so it's never repeated; push payloads contain only the reminder text (a meal name at most), never weights or numbers.
- **Apple Health:** nothing is read unless you build the Shortcut; tokens are random, stored only as SHA-256 hashes, limited to 5 active and 60 uploads an hour, and revocable. Samples are range-checked and future dates are rejected.
- **Your control:** export all data as JSON (including reports, reminder history, device and token records without their secrets); delete your account, which removes every row (cascades from `auth.users`) and your files.
- **Not medical advice:** targets are user-chosen and never changed automatically. Unsafe targets are blocked or need acknowledgement, and the app never suggests skipping meals or compensatory exercise.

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

### Phase 2: AI nutrition intelligence ✅
- [x] Natural-language food logging ("two slices of pepperoni pizza and a small Coke"), with confidence shown before saving
- [x] AI meal replacements: asks where you are (home, work, traveling, restaurant, grocery, takeout) and offers at least three options matched to remaining calories, protein, preferences and exclusions
- [x] Daily adjustment engine: after an unplanned meal or change, proposes changes to the remaining meals with a side-by-side comparison; accept all, accept some, edit, keep the original, or recalculate. Never alters eaten meals or the template; never suggests skipping necessary meals, extreme restriction or compensatory exercise
- [x] Conversational assistant with tool calling over your real data; asks before changing anything
- [x] USDA FoodData Central and Open Food Facts lookups
- [x] Also added: health screening with calorie floors and a pace cap, a target calculator, allergens as hard exclusions, and a plan generator with a plan library

### Phase 3: Location-based food discovery ✅
- [x] Location permission on demand, or manual address/ZIP
- [x] Nearby restaurants, grocery stores, delis and takeout via Google Places
- [x] Specific menu items with estimated calories and protein, source and confidence; price, hours, distance, travel time, rating, directions and ordering links
- [x] Filters and replacement of a planned meal with the chosen option

### Phase 4: Advanced tracking ✅
- [x] Interactive charts (Recharts): weight with rolling average, weekly change, planned vs actual, protein, adherence, unplanned frequency, activity; week to year views
- [x] Waist, body fat, steps, exercise, water, sleep, progress photos
- [x] Grocery list ticks synced across devices
- [x] Weekly progress reports (computed by code, narrative by AI when configured)
- [x] Configurable, non-judgmental push reminders with quiet hours
- [x] Barcode scanning (camera or typed) and food photo analysis
- [x] Apple Health via a personal Shortcut token

### Since Phase 4 ✅
- [x] Self-hosting with Docker, Nginx and a deploy script; AI layer on the Claude API
- [x] Google and Facebook sign-in, public privacy page
- [x] Plan start dates and weekly repeat, with scheduled plans
- [x] Plan generation honours disliked cuisines, must-have foods and cooking methods
- [x] Store-specific shopping lists (Trader Joe's, Whole Foods, Costco and more)
- [x] Personalised "&lt;Name&gt;'s Meal Compass" header

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `DATABASE_URL is not set` | Add it to `.env.local` (local) or the Vercel project settings, then restart. |
| Every page sends me back to `/login` | Locally, set `AUTH_MODE=dev`. In production, check `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and that the site's domain is in Supabase's URL configuration. |
| `AUTH_MODE=dev is not allowed in production` | Remove `AUTH_MODE` from production environment variables. |
| `prepared statement … already exists` on Supabase | Use the transaction pooler URL (port 6543). The client already disables prepared statements. |
| Magic link opens "That sign-in link has expired" | Add `https://<domain>/auth/callback` to Supabase redirect URLs, and open the link in the same browser. |
| Email link says it opened in a different browser | Links normally only sign you in in the browser that asked for them (the email is still confirmed). To make them work anywhere, in Supabase **Authentication → Emails**, change the link in **Confirm signup** and **Magic link** to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`. |
| Redirects go to `0.0.0.0:3000` | Set `SITE_URL` to your public URL. The Docker setup sets it from `APP_DOMAIN`. |
| "We couldn't find a meal plan layout we recognise" | Paste the plan as text with one ingredient per line (`- 5 oz grilled salmon (290 kcal, 31.5 g protein)`), enter it manually, or set `ANTHROPIC_API_KEY`. |
| Image import asks for AI | Image reading needs `ANTHROPIC_API_KEY`. |
| Uploads aren't stored in Supabase Storage | Set `SUPABASE_SERVICE_ROLE_KEY` and run `0002_storage.sql`. Import still works without it; the file just isn't kept. |
| "Push notifications aren't configured" | Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, then redeploy. |
| Reminders never arrive | Check a scheduler calls `/api/cron/notifications` every 15 minutes with `CRON_SECRET`, that the device is subscribed (Settings → Notifications → Send a test), and on iPhone that the app was opened from the Home Screen. |
| Barcode camera doesn't open | The camera needs HTTPS (or localhost) and permission. Type the digits instead. |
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
| `./deploy/deploy.sh …` | Self-hosting: init, nginx, migrate, deploy, backup, logs (see [Self-hosting](#self-hosting-on-your-own-server)) |
| `npm run db:local` | Create a local database with the schema (needs `DATABASE_URL`) |
| `npm run build:sample` | Regenerate `src/data/sample-mediterranean-plan.json` from the sample PDF (fails if any total doesn't match) |
| `node scripts/build-icons.mjs` | Regenerate PWA icons from `public/icons/icon.svg` |

---

MyMeal Compass is a planning and tracking tool and does not provide medical advice. If you're unsure about the right targets for you, talk to a doctor or registered dietitian.
