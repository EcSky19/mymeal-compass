-- MyMeal Compass Phase 2: safety screening, allergens, activity level, generated plans.

-- Activity level for the target calculator (Mifflin-St Jeor × activity factor).
alter table profiles add column activity_level text
  check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active'));

-- Allergens are hard blocks (never suggested, flagged everywhere); exclusions stay "dislikes".
alter table user_preferences add column allergens text[] not null default '{}';

-- Generated and library plans go through the same review screen as imports.
alter type import_source add value if not exists 'generated';

-- ---------------------------------------------------------------------------
-- Health screening (sensitive). Owner-only; never sent to third parties.
-- Used only to decide which targets and suggestions are allowed.
-- ---------------------------------------------------------------------------
create table health_screening (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pregnant_or_breastfeeding boolean not null default false,
  eating_disorder_history boolean not null default false,
  diabetes boolean not null default false,
  glucose_lowering_medication boolean not null default false, -- insulin, sulfonylureas
  kidney_disease boolean not null default false,
  glp1_medication boolean not null default false,
  medical_supervision boolean not null default false,
  notes text,
  disclaimer_accepted_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger health_screening_updated before update on health_screening for each row execute function set_updated_at();

alter table health_screening enable row level security;
create policy health_screening_owner on health_screening for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on health_screening to authenticated;

-- Which plan style a generated plan came from (library entry id or 'custom').
alter table meal_plan_templates add column library_id text;
