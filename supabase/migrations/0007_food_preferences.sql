-- More food preferences for plan generation:
-- disliked_cuisines: cuisines to leave out of generated plans.
-- must_have_foods: foods a generated week should include.
alter table user_preferences
  add column disliked_cuisines text[] not null default '{}',
  add column must_have_foods text[] not null default '{}';
