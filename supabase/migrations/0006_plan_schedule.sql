-- Meal plan schedule: a start date and whether the week repeats.
--
-- starts_on: the first local date the plan is used. The plan in effect on a date is the approved
--   template with the latest starts_on on or before that date, so a plan can be scheduled to start
--   in the future while the current one keeps running until the day before.
-- repeats_weekly: true repeats the week indefinitely (the original behaviour); false uses the plan
--   for the 7 days from starts_on only.
alter table meal_plan_templates
  add column starts_on date,
  add column repeats_weekly boolean not null default true;

-- The active plan keeps working exactly as before: in effect from when it was approved, repeating.
update meal_plan_templates
set starts_on = coalesce(approved_at, created_at)::date
where is_active and starts_on is null;

create index meal_plan_templates_schedule_idx on meal_plan_templates (user_id, starts_on) where starts_on is not null;
