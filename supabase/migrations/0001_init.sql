-- MyMeal Compass — initial schema
-- Target: PostgreSQL 15+ on Supabase. Every user-owned table has Row Level Security
-- keyed on auth.uid(). Planned values (templates and daily snapshots) are stored
-- separately from actual consumption (consumption_logs). Historical rows are never
-- overwritten: daily plans are snapshots, consumption logs are voided rather than deleted.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type meal_slot as enum ('breakfast', 'lunch', 'snack', 'dinner', 'extra');
create type meal_status as enum ('planned', 'completed', 'partial', 'modified', 'replaced', 'skipped');
create type plan_status as enum ('draft', 'approved', 'archived');
create type nutrition_source as enum ('imported', 'usda', 'open_food_facts', 'restaurant', 'user', 'ai_estimate', 'calculated');
create type confidence_level as enum ('high', 'medium', 'low');
create type daily_meal_origin as enum ('template', 'replacement', 'unplanned', 'moved', 'manual');
create type grocery_category as enum ('meat_poultry', 'seafood', 'dairy', 'fruits', 'vegetables', 'grains_bread', 'nuts', 'oils_seasonings', 'other');
create type import_source as enum ('pdf', 'docx', 'xlsx', 'image', 'text', 'manual', 'seed');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Users (profile row per auth.users row)
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone text not null default 'UTC',
  unit_system text not null default 'us' check (unit_system in ('us', 'metric')),
  sex text check (sex in ('female', 'male', 'other', 'unspecified')),
  birth_year int check (birth_year between 1900 and 2100),
  height_cm numeric(5,1) check (height_cm > 0),
  starting_weight_kg numeric(6,2) check (starting_weight_kg > 0),
  goal_weight_kg numeric(6,2) check (goal_weight_kg > 0),
  primary_goal text not null default 'weight_loss' check (primary_goal in ('weight_loss', 'maintenance', 'muscle_gain', 'general_health')),
  onboarding_completed_at timestamptz,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  location_history_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on profiles for each row execute function set_updated_at();

-- Create a profile automatically when a user signs up.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- User preferences
-- ---------------------------------------------------------------------------
create table user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_cuisines text[] not null default '{}',
  liked_foods text[] not null default '{}',
  excluded_ingredients text[] not null default '{}',
  cooking_methods text[] not null default '{}',
  avoid_cooking_methods text[] not null default '{}',
  egg_styles text[] not null default '{}',
  dietary_notes text,
  meal_times jsonb not null default '{"breakfast":"08:00","lunch":"12:30","snack":"15:30","dinner":"19:00"}',
  notifications jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create trigger user_preferences_updated before update on user_preferences for each row execute function set_updated_at();

create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Nutrition targets (versioned; never edited in place once a day has used them)
-- ---------------------------------------------------------------------------
create table nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  effective_from date not null,
  calories_kcal int not null check (calories_kcal between 800 and 6000),
  protein_min_g int not null check (protein_min_g >= 0),
  protein_max_g int not null check (protein_max_g >= protein_min_g),
  carbs_g int check (carbs_g >= 0),
  fat_g int check (fat_g >= 0),
  fiber_g int check (fiber_g >= 0),
  water_ml int check (water_ml >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, effective_from)
);
create index nutrition_targets_user_idx on nutrition_targets (user_id, effective_from desc);

-- ---------------------------------------------------------------------------
-- Food database entries (nutrition per 100 g, global or user-owned)
-- ---------------------------------------------------------------------------
create table food_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade, -- null = shared catalog
  name text not null,
  brand text,
  source nutrition_source not null,
  source_ref text,            -- e.g. FDC id, OFF barcode
  confidence confidence_level not null default 'medium',
  kcal_per_100g numeric(7,2) not null check (kcal_per_100g >= 0),
  protein_per_100g numeric(6,2) not null default 0 check (protein_per_100g >= 0),
  carbs_per_100g numeric(6,2) not null default 0 check (carbs_per_100g >= 0),
  fat_per_100g numeric(6,2) not null default 0 check (fat_per_100g >= 0),
  fiber_per_100g numeric(6,2),
  -- grams per non-mass unit, e.g. {"piece": 50, "slice": 30, "cup": 245}
  unit_grams jsonb not null default '{}',
  barcode text,
  created_at timestamptz not null default now()
);
create index food_items_name_idx on food_items (lower(name));
create unique index food_items_source_ref_idx on food_items (source, source_ref) where source_ref is not null and owner_id is null;

-- ---------------------------------------------------------------------------
-- Ingredients (canonical names used for grocery aggregation)
-- ---------------------------------------------------------------------------
create table ingredients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade, -- null = shared
  name text not null,
  category grocery_category not null default 'other',
  default_food_id uuid references food_items (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index ingredients_name_owner_idx on ingredients (lower(name), coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Meal plan imports (raw upload + AI extraction awaiting review)
-- ---------------------------------------------------------------------------
create table meal_plan_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source import_source not null,
  file_path text,               -- Supabase Storage path in private bucket 'meal-plan-uploads'
  original_filename text,
  raw_text text,
  extraction jsonb,             -- structured output from the extractor
  validation jsonb,             -- discrepancies found by deterministic validation
  extractor text,               -- 'openai:<model>' or 'heuristic'
  status text not null default 'pending' check (status in ('pending', 'extracted', 'failed', 'approved', 'discarded')),
  error text,
  template_id uuid,
  created_at timestamptz not null default now()
);
create index meal_plan_imports_user_idx on meal_plan_imports (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Weekly meal plan templates  (the approved, original plan — never mutated by daily changes)
-- ---------------------------------------------------------------------------
create table meal_plan_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  status plan_status not null default 'draft',
  is_active boolean not null default false,
  import_id uuid references meal_plan_imports (id) on delete set null,
  duplicated_from uuid references meal_plan_templates (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_active_template_per_user on meal_plan_templates (user_id) where is_active;
create trigger meal_plan_templates_updated before update on meal_plan_templates for each row execute function set_updated_at();
alter table meal_plan_imports add constraint meal_plan_imports_template_fk foreign key (template_id) references meal_plan_templates (id) on delete set null;

-- Meals within a template (day_of_week: 1 = Monday … 7 = Sunday, ISO)
create table meals (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references meal_plan_templates (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  slot meal_slot not null,
  position smallint not null default 0,
  name text not null,
  scheduled_time time,
  instructions text,
  image_url text,
  stated_kcal numeric(7,1),     -- totals as printed in the imported document (for validation)
  stated_protein_g numeric(6,1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meals_template_idx on meals (template_id, day_of_week, slot, position);
create trigger meals_updated before update on meals for each row execute function set_updated_at();

create table meal_ingredients (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references meals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position smallint not null default 0,
  ingredient_id uuid references ingredients (id) on delete set null,
  food_item_id uuid references food_items (id) on delete set null,
  name text not null,
  quantity numeric(9,2) not null check (quantity > 0),
  unit text not null,
  portion_text text,            -- portion as written in the source, e.g. '5–6 olives'
  grams numeric(9,2) check (grams >= 0),
  kcal numeric(7,1) not null check (kcal >= 0),
  protein_g numeric(6,1) not null default 0 check (protein_g >= 0),
  carbs_g numeric(6,1) check (carbs_g >= 0),   -- null = not provided by source
  fat_g numeric(6,1) check (fat_g >= 0),
  nutrition_source nutrition_source not null,
  confidence confidence_level not null default 'medium',
  grocery_category grocery_category not null default 'other',
  notes text
);
create index meal_ingredients_meal_idx on meal_ingredients (meal_id, position);

-- ---------------------------------------------------------------------------
-- Daily meal plans (a frozen snapshot of the template for one local date)
-- ---------------------------------------------------------------------------
create table daily_meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,               -- user's local date
  timezone text not null,
  template_id uuid references meal_plan_templates (id) on delete set null,
  target_calories_kcal int not null,
  target_protein_min_g int not null,
  target_protein_max_g int not null,
  is_customized boolean not null default false,  -- true once the user moved/replaced/edited anything
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plan_date)
);
create trigger daily_meal_plans_updated before update on daily_meal_plans for each row execute function set_updated_at();

create table daily_meals (
  id uuid primary key default gen_random_uuid(),
  daily_plan_id uuid not null references daily_meal_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  source_meal_id uuid references meals (id) on delete set null,
  origin daily_meal_origin not null default 'template',
  replaces_daily_meal_id uuid references daily_meals (id) on delete set null,
  slot meal_slot not null,
  position smallint not null default 0,
  name text not null,
  scheduled_time time,
  instructions text,
  image_url text,
  status meal_status not null default 'planned',
  status_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index daily_meals_plan_idx on daily_meals (daily_plan_id, slot, position);
create trigger daily_meals_updated before update on daily_meals for each row execute function set_updated_at();

create table daily_meal_ingredients (
  id uuid primary key default gen_random_uuid(),
  daily_meal_id uuid not null references daily_meals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  source_meal_ingredient_id uuid references meal_ingredients (id) on delete set null,
  position smallint not null default 0,
  ingredient_id uuid references ingredients (id) on delete set null,
  food_item_id uuid references food_items (id) on delete set null,
  name text not null,
  quantity numeric(9,2) not null check (quantity > 0),
  unit text not null,
  portion_text text,
  grams numeric(9,2),
  kcal numeric(7,1) not null check (kcal >= 0),
  protein_g numeric(6,1) not null default 0,
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  nutrition_source nutrition_source not null,
  confidence confidence_level not null default 'medium',
  grocery_category grocery_category not null default 'other'
);
create index daily_meal_ingredients_meal_idx on daily_meal_ingredients (daily_meal_id, position);

-- ---------------------------------------------------------------------------
-- Consumption logs (ACTUAL intake). One active log per daily meal; undo voids it.
-- ---------------------------------------------------------------------------
create table consumption_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_plan_id uuid not null references daily_meal_plans (id) on delete cascade,
  daily_meal_id uuid references daily_meals (id) on delete set null, -- null = unplanned addition
  log_date date not null,
  consumed_at timestamptz not null default now(),
  timezone text not null,
  description text,
  kcal numeric(7,1) not null check (kcal >= 0),
  protein_g numeric(6,1) not null default 0,
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  nutrition_source nutrition_source not null default 'calculated',
  confidence confidence_level not null default 'high',
  is_unplanned boolean not null default false,
  revision int not null default 1,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_active_log_per_meal on consumption_logs (daily_meal_id) where voided_at is null and daily_meal_id is not null;
create index consumption_logs_user_date_idx on consumption_logs (user_id, log_date) where voided_at is null;
create trigger consumption_logs_updated before update on consumption_logs for each row execute function set_updated_at();

create table consumption_log_items (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references consumption_logs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_meal_ingredient_id uuid references daily_meal_ingredients (id) on delete set null,
  name text not null,
  planned_quantity numeric(9,2),
  consumed_quantity numeric(9,2) not null check (consumed_quantity >= 0),
  unit text not null,
  kcal numeric(7,1) not null,
  protein_g numeric(6,1) not null default 0,
  carbs_g numeric(6,1),
  fat_g numeric(6,1)
);
create index consumption_log_items_log_idx on consumption_log_items (log_id);

-- ---------------------------------------------------------------------------
-- Meal replacements and adjustment history (audit trail; append-only)
-- ---------------------------------------------------------------------------
create table meal_replacements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  original_daily_meal_id uuid not null references daily_meals (id) on delete cascade,
  replacement_daily_meal_id uuid references daily_meals (id) on delete set null,
  context text check (context in ('home', 'work', 'traveling', 'restaurant', 'grocery', 'takeout', 'plan', 'favorite', 'manual')),
  options jsonb,               -- the alternatives that were offered
  chosen_option jsonb,
  explanation text,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'rejected', 'reverted')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table meal_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_plan_id uuid not null references daily_meal_plans (id) on delete cascade,
  daily_meal_id uuid references daily_meals (id) on delete set null,
  action text not null, -- complete, undo, portion, skip, unskip, reschedule, move, replace, revert_replace, engine_adjust, edit_log
  before_state jsonb,
  after_state jsonb,
  reason text,
  actor text not null default 'user' check (actor in ('user', 'assistant', 'system')),
  created_at timestamptz not null default now()
);
create index meal_adjustments_plan_idx on meal_adjustments (daily_plan_id, created_at);

-- ---------------------------------------------------------------------------
-- Weight, body measurements and activity
-- ---------------------------------------------------------------------------
create table weight_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  measured_on date not null,
  measured_at timestamptz not null default now(),
  timezone text not null default 'UTC',
  weight_kg numeric(6,2) not null check (weight_kg between 20 and 500),
  note text,
  created_at timestamptz not null default now()
);
create index weight_measurements_user_idx on weight_measurements (user_id, measured_on);

create table body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  measured_on date not null,
  waist_cm numeric(5,1) check (waist_cm > 0),
  body_fat_pct numeric(4,1) check (body_fat_pct between 1 and 75),
  photo_path text,          -- private Storage bucket 'progress-photos'
  note text,
  created_at timestamptz not null default now()
);
create index body_measurements_user_idx on body_measurements (user_id, measured_on);

create table activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  steps int check (steps >= 0),
  exercise_minutes int check (exercise_minutes >= 0),
  exercise_description text,
  water_ml int check (water_ml >= 0),
  sleep_hours numeric(4,1) check (sleep_hours between 0 and 24),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);
create trigger activity_logs_updated before update on activity_logs for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Grocery lists
-- ---------------------------------------------------------------------------
create table grocery_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  template_id uuid references meal_plan_templates (id) on delete set null,
  servings_multiplier numeric(4,2) not null default 1 check (servings_multiplier > 0),
  generated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create table grocery_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references grocery_lists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category grocery_category not null,
  quantity numeric(10,2) not null,
  unit text not null,
  grams numeric(10,2),
  purchased boolean not null default false,
  have_at_home boolean not null default false,
  is_manual boolean not null default false
);
create index grocery_list_items_list_idx on grocery_list_items (list_id, category);

-- ---------------------------------------------------------------------------
-- Favorite meals (self-contained snapshot so favorites survive template deletion)
-- ---------------------------------------------------------------------------
create table favorite_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  slot meal_slot,
  instructions text,
  image_url text,
  ingredients jsonb not null,   -- [{name, quantity, unit, grams, kcal, protein_g, carbs_g, fat_g, nutrition_source, confidence, grocery_category}]
  kcal numeric(7,1) not null,
  protein_g numeric(6,1) not null,
  source_meal_id uuid references meals (id) on delete set null,
  created_at timestamptz not null default now()
);
create index favorite_meals_user_idx on favorite_meals (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- AI conversations
-- ---------------------------------------------------------------------------
create table ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null,
  tool_calls jsonb,
  pending_action jsonb,  -- proposed change awaiting the user's confirmation
  created_at timestamptz not null default now()
);
create index ai_messages_conv_idx on ai_messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Weekly progress reports
-- ---------------------------------------------------------------------------
create table weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  metrics jsonb not null,        -- deterministic numbers (averages, adherence, counts)
  narrative text,                -- AI-written observations, generated from metrics only
  generated_by text,
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

-- ---------------------------------------------------------------------------
-- Rate limiting (per user + bucket, fixed window)
-- ---------------------------------------------------------------------------
create table rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (user_id, bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'user_preferences', 'nutrition_targets', 'meal_plan_imports', 'meal_plan_templates', 'meals',
    'meal_ingredients', 'daily_meal_plans', 'daily_meals', 'daily_meal_ingredients', 'consumption_logs',
    'consumption_log_items', 'meal_replacements', 'meal_adjustments', 'weight_measurements',
    'body_measurements', 'activity_logs', 'grocery_lists', 'grocery_list_items', 'favorite_meals',
    'ai_conversations', 'ai_messages', 'weekly_reports', 'rate_limits'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_owner', t);
  end loop;
end $$;

alter table profiles enable row level security;
create policy profiles_owner on profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Shared catalog rows (owner_id null) are readable by everyone signed in; private rows only by their owner.
alter table food_items enable row level security;
create policy food_items_read on food_items for select to authenticated using (owner_id is null or owner_id = auth.uid());
create policy food_items_write on food_items for insert to authenticated with check (owner_id = auth.uid());
create policy food_items_update on food_items for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy food_items_delete on food_items for delete to authenticated using (owner_id = auth.uid());

alter table ingredients enable row level security;
create policy ingredients_read on ingredients for select to authenticated using (owner_id is null or owner_id = auth.uid());
create policy ingredients_write on ingredients for insert to authenticated with check (owner_id = auth.uid());
create policy ingredients_update on ingredients for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy ingredients_delete on ingredients for delete to authenticated using (owner_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
