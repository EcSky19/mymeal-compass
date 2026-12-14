import "server-only";
import { z } from "zod";
import type { Tx } from "../db/client";
import { withUser } from "../db/client";
import { localToday } from "../dates";
import { getScreening } from "./safety";
import type { Targets } from "../nutrition/types";
import { ALLERGEN_IDS, type AllergenId } from "../nutrition/allergens";

export const DEFAULT_TARGETS: Targets = { calories_kcal: 2000, protein_min_g: 90, protein_max_g: 130 };

export async function getTimezone(tx: Tx, userId: string): Promise<string> {
  const [row] = await tx<{ timezone: string }[]>`select timezone from profiles where id = ${userId}`;
  return row?.timezone ?? "UTC";
}

export async function getCurrentTargets(tx: Tx, userId: string, date: string): Promise<Targets> {
  const [row] = await tx<Targets[]>`
    select calories_kcal, protein_min_g, protein_max_g from nutrition_targets
    where user_id = ${userId} and effective_from <= ${date}
    order by effective_from desc limit 1`;
  if (row) return row;
  // Targets set "today" in one time zone can be a day ahead of another; fall back to the earliest.
  const [first] = await tx<Targets[]>`
    select calories_kcal, protein_min_g, protein_max_g from nutrition_targets where user_id = ${userId} order by effective_from asc limit 1`;
  return first ?? DEFAULT_TARGETS;
}

export const profileSchema = z.object({
  display_name: z.string().trim().min(1).max(80).nullable(),
  timezone: z.string().min(1).max(64).refine(isValidTimeZone, "Unknown time zone"),
  unit_system: z.enum(["us", "metric"]),
  sex: z.enum(["female", "male", "other", "unspecified"]).nullable(),
  birth_year: z.number().int().min(1900).max(2100).nullable(),
  height_cm: z.number().positive().max(275).nullable(),
  starting_weight_kg: z.number().min(20).max(500).nullable(),
  goal_weight_kg: z.number().min(20).max(500).nullable(),
  primary_goal: z.enum(["weight_loss", "maintenance", "muscle_gain", "general_health"]),
  theme: z.enum(["system", "light", "dark"]),
  activity_level: z.enum(["sedentary", "light", "moderate", "active", "very_active"]).nullable().optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const preferencesSchema = z.object({
  preferred_cuisines: z.array(z.string().trim().min(1).max(60)).max(30),
  liked_foods: z.array(z.string().trim().min(1).max(80)).max(100),
  disliked_cuisines: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  must_have_foods: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  excluded_ingredients: z.array(z.string().trim().min(1).max(80)).max(100),
  allergens: z.array(z.enum(ALLERGEN_IDS as [AllergenId, ...AllergenId[]])).max(20).default([]),
  cooking_methods: z.array(z.string().trim().min(1).max(80)).max(30),
  avoid_cooking_methods: z.array(z.string().trim().min(1).max(120)).max(30),
  egg_styles: z.array(z.string().trim().min(1).max(40)).max(10),
  dietary_notes: z.string().max(2000).nullable(),
  meal_times: z.record(z.enum(["breakfast", "lunch", "snack", "dinner"]), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export const targetsSchema = z
  .object({
    calories_kcal: z.number().int().min(800, "Below 800 kcal is not supported").max(6000),
    protein_min_g: z.number().int().min(0).max(400),
    protein_max_g: z.number().int().min(0).max(400),
    carbs_g: z.number().int().min(0).max(1000).nullable().optional(),
    fat_g: z.number().int().min(0).max(400).nullable().optional(),
  })
  .refine((t) => t.protein_max_g >= t.protein_min_g, { message: "Maximum protein must be at least the minimum", path: ["protein_max_g"] });
export type TargetsInput = z.infer<typeof targetsSchema>;

function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export async function getProfileBundle(userId: string) {
  return withUser(userId, async (tx) => {
    const [profile] = await tx`select * from profiles where id = ${userId}`;
    const [prefs] = await tx`select * from user_preferences where user_id = ${userId}`;
    const tz = profile?.timezone ?? "UTC";
    const today = localToday(tz);
    const targets = await getCurrentTargets(tx, userId, today);
    const [latestWeight] = await tx`
      select weight_kg, measured_on from weight_measurements where user_id = ${userId} order by measured_on desc, measured_at desc limit 1`;
    const [activeTemplate] = await tx`
      select id, name, to_char(starts_on, 'YYYY-MM-DD') as starts_on, repeats_weekly
      from meal_plan_templates where user_id = ${userId} and is_active limit 1`;
    const screening = await getScreening(tx, userId);
    return {
      screening,
      profile: profile ?? null,
      preferences: prefs ?? null,
      targets,
      today,
      latest_weight: latestWeight ?? null,
      active_template: activeTemplate ?? null,
    };
  });
}

export async function ensureProfile(tx: Tx, userId: string, email: string | null) {
  await tx`
    insert into profiles (id, display_name) values (${userId}, ${email ? email.split("@")[0] : null})
    on conflict (id) do nothing`;
  await tx`insert into user_preferences (user_id) values (${userId}) on conflict (user_id) do nothing`;
}

export async function updateProfile(tx: Tx, userId: string, p: ProfileInput) {
  await tx`
    update profiles set display_name = ${p.display_name}, timezone = ${p.timezone}, unit_system = ${p.unit_system}, sex = ${p.sex},
      birth_year = ${p.birth_year}, height_cm = ${p.height_cm}, starting_weight_kg = ${p.starting_weight_kg},
      goal_weight_kg = ${p.goal_weight_kg}, primary_goal = ${p.primary_goal}, theme = ${p.theme},
      activity_level = ${p.activity_level === undefined ? tx`activity_level` : p.activity_level}
    where id = ${userId}`;
}

export async function updatePreferences(tx: Tx, userId: string, p: PreferencesInput) {
  await tx`
    insert into user_preferences (user_id, preferred_cuisines, liked_foods, disliked_cuisines, must_have_foods, excluded_ingredients, allergens,
      cooking_methods, avoid_cooking_methods, egg_styles, dietary_notes, meal_times)
    values (${userId}, ${p.preferred_cuisines}, ${p.liked_foods}, ${p.disliked_cuisines ?? []}, ${p.must_have_foods ?? []}, ${p.excluded_ingredients},
      ${p.allergens ?? []}, ${p.cooking_methods}, ${p.avoid_cooking_methods}, ${p.egg_styles}, ${p.dietary_notes}, ${tx.json(p.meal_times)})
    on conflict (user_id) do update set preferred_cuisines = excluded.preferred_cuisines, liked_foods = excluded.liked_foods,
      disliked_cuisines = excluded.disliked_cuisines, must_have_foods = excluded.must_have_foods,
      excluded_ingredients = excluded.excluded_ingredients, allergens = excluded.allergens, cooking_methods = excluded.cooking_methods,
      avoid_cooking_methods = excluded.avoid_cooking_methods, egg_styles = excluded.egg_styles,
      dietary_notes = excluded.dietary_notes, meal_times = excluded.meal_times`;
}

/**
 * Targets are versioned by date so past days keep the targets they were planned with.
 * Changing targets today updates today's version; today's not-yet-logged plan picks them up.
 */
export async function setTargets(tx: Tx, userId: string, t: TargetsInput) {
  const today = localToday(await getTimezone(tx, userId));
  await tx`
    insert into nutrition_targets (user_id, effective_from, calories_kcal, protein_min_g, protein_max_g, carbs_g, fat_g)
    values (${userId}, ${today}, ${t.calories_kcal}, ${t.protein_min_g}, ${t.protein_max_g}, ${t.carbs_g ?? null}, ${t.fat_g ?? null})
    on conflict (user_id, effective_from) do update set calories_kcal = excluded.calories_kcal, protein_min_g = excluded.protein_min_g,
      protein_max_g = excluded.protein_max_g, carbs_g = excluded.carbs_g, fat_g = excluded.fat_g`;
  await tx`
    update daily_meal_plans set target_calories_kcal = ${t.calories_kcal}, target_protein_min_g = ${t.protein_min_g},
      target_protein_max_g = ${t.protein_max_g}
    where user_id = ${userId} and plan_date >= ${today}`;
}

export async function addWeight(tx: Tx, userId: string, weightKg: number, date: string, note?: string | null) {
  const tz = await getTimezone(tx, userId);
  await tx`
    insert into weight_measurements (user_id, measured_on, timezone, weight_kg, note)
    values (${userId}, ${date}, ${tz}, ${weightKg}, ${note ?? null})`;
}
