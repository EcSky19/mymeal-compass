/**
 * Deterministic weekly plan generator. Builds a 7-day plan from the meal bank, scaled to
 * the user's calorie target, respecting allergens, exclusions and diet, preferring their
 * cuisines and liked foods, and avoiding repeats on neighbouring days.
 *
 * The result is a normal ExtractedPlan, so it goes through the same review screen as an
 * imported plan before it can be used.
 */
import type { ExtractedPlan } from "../import/schema";
import { checkMeal } from "../nutrition/allergens";
import type { MealSlot, Targets } from "../nutrition/types";
import { cuisinesFrom, mentionsFood, usesAnyMethod } from "./methods";
import { MEAL_BANK, bankKcal, buildLines, fitFactor, fitsDiet, type BankMeal, type Cuisine, type Diet } from "./meal-bank";

export interface GeneratorPrefs {
  allergens: string[];
  excluded_ingredients: string[];
  preferred_cuisines: string[];
  liked_foods: string[];
  /** Left out of generated plans (unless nothing else fits a meal slot). */
  disliked_cuisines?: string[];
  /** Each should appear at least once in a generated week. */
  must_have_foods?: string[];
  /** Favoured. */
  cooking_methods?: string[];
  /** Strictly left out. */
  avoid_cooking_methods?: string[];
  meal_times?: Record<string, string>;
}

export interface LibraryStyle {
  id: string;
  name: string;
  description: string;
  diet: Diet;
  cuisine: Cuisine | null; // preferred cuisine (null = follow the user's preferences)
  quick_only: boolean;
  protein_weight: number; // how strongly to favour protein-dense meals
}

export const LIBRARY: LibraryStyle[] = [
  { id: "mediterranean", name: "Mediterranean week", description: "Greek and Turkish-inspired meals: grilled fish and chicken, bulgur, salads, yogurt and olive oil.", diet: "any", cuisine: "mediterranean", quick_only: false, protein_weight: 1 },
  { id: "high-protein", name: "High-protein everyday", description: "Simple meals that make protein targets easy: eggs, yogurt, chicken, fish and lean beef.", diet: "any", cuisine: null, quick_only: false, protein_weight: 2.5 },
  { id: "pescatarian", name: "Pescatarian", description: "Fish, seafood, eggs, dairy and plants. No meat or poultry.", diet: "pescatarian", cuisine: "mediterranean", quick_only: false, protein_weight: 1.5 },
  { id: "vegetarian", name: "Vegetarian", description: "Eggs, dairy, legumes and tofu. No meat or fish.", diet: "vegetarian", cuisine: null, quick_only: false, protein_weight: 2 },
  { id: "vegan", name: "Plant-based", description: "Legumes, tofu, grains, nuts and vegetables. No animal products.", diet: "vegan", cuisine: null, quick_only: false, protein_weight: 2 },
  { id: "quick", name: "Quick and simple", description: "Meals that take about 15 minutes or less, many with no cooking.", diet: "any", cuisine: null, quick_only: true, protein_weight: 1.5 },
];

export const SLOT_SHARE: Record<Exclude<MealSlot, "extra">, number> = { breakfast: 0.25, lunch: 0.32, snack: 0.13, dinner: 0.3 };
const SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const;

export function mealText(m: BankMeal): string {
  return [m.name, m.instructions, ...m.parts.map((x) => x.ref.replace(/-/g, " "))].join(" ").toLowerCase();
}

/**
 * Meals that may go in a slot: right diet, no allergens or excluded foods, no avoided cooking
 * method (all strict), and not a disliked cuisine. Disliked cuisines are dropped only while
 * something else still fits, so a slot is never left empty because of a dislike alone.
 */
export function eligibleMeals(slot: MealSlot, prefs: GeneratorPrefs, diet: Diet, quickOnly: boolean): BankMeal[] {
  const avoid = prefs.avoid_cooking_methods ?? [];
  const strict = MEAL_BANK.filter(
    (m) => m.slots.includes(slot) && fitsDiet(m, diet) && (!quickOnly || m.quick) &&
      checkMeal({ name: m.name, lines: buildLines(m) }, prefs).ok &&
      !usesAnyMethod(mealText(m), avoid),
  );
  const disliked = cuisinesFrom(prefs.disliked_cuisines ?? []);
  const liked = strict.filter((m) => !disliked.has(m.cuisine));
  return liked.length ? liked : strict;
}

function score(m: BankMeal, prefs: GeneratorPrefs, style: LibraryStyle, targets: Targets): number {
  const { kcal, protein_g } = bankKcal(m);
  const needDensity = (targets.protein_min_g * 4) / targets.calories_kcal; // share of kcal from protein needed
  const density = kcal > 0 ? (protein_g * 4) / kcal : 0;
  const cuisines = cuisinesFrom(prefs.preferred_cuisines);
  if (style.cuisine) cuisines.add(style.cuisine);
  const text = mealText(m);
  const liked = prefs.liked_foods.filter((f) => text.includes(f.toLowerCase().split(" ")[0])).length;
  const mustHave = (prefs.must_have_foods ?? []).filter((f) => mentionsFood(text, f)).length;
  return (
    style.protein_weight * Math.min(density, 0.5) * (needDensity > 0.25 ? 2 : 1) +
    (cuisines.has(m.cuisine) ? 0.25 : 0) +
    Math.min(liked, 3) * 0.05 +
    (usesAnyMethod(text, prefs.cooking_methods ?? []) ? 0.15 : 0) +
    Math.min(mustHave, 2) * 0.1
  );
}

export interface GenerateOptions {
  style: LibraryStyle;
  seed?: number;
}

export function generatePlan(targets: Targets, prefs: GeneratorPrefs, opts: GenerateOptions): { plan: ExtractedPlan; gaps: string[] } {
  const { style } = opts;
  const seed = opts.seed ?? 0;
  const gaps: string[] = [];
  const pools = Object.fromEntries(
    SLOTS.map((slot) => {
      const pool = eligibleMeals(slot, prefs, style.diet, style.quick_only)
        .map((m) => ({ m, s: score(m, prefs, style, targets) }))
        .sort((a, b) => b.s - a.s || a.m.id.localeCompare(b.m.id))
        .map((x) => x.m);
      if (pool.length === 0) gaps.push(`No ${slot} ideas fit your allergies, exclusions and diet. Add your own ${slot} on the review screen.`);
      return [slot, pool];
    }),
  ) as Record<(typeof SLOTS)[number], BankMeal[]>;

  const meals: ExtractedPlan["meals"] = [];
  const recent: Record<string, string[]> = { breakfast: [], lunch: [], snack: [], dinner: [] };
  const usedThisDay = new Set<string>();
  for (let day = 1; day <= 7; day++) {
    usedThisDay.clear();
    for (const slot of SLOTS) {
      const pool = pools[slot].filter((m) => !usedThisDay.has(m.id));
      if (pool.length === 0) continue;
      // Prefer the top-scored meals, rotate through them, and skip the last two days' picks.
      const top = pool.slice(0, Math.max(3, Math.min(pool.length, 6)));
      const fresh = top.filter((m) => !recent[slot].slice(-2).includes(m.id));
      const choices = fresh.length ? fresh : top;
      const pick = choices[(day - 1 + seed) % choices.length];
      usedThisDay.add(pick.id);
      recent[slot].push(pick.id);
      meals.push(toPlanMeal(pick, day, slot, prefs, targets));
    }
  }
  ensureMustHaves(meals, pools, prefs, targets, gaps);
  return {
    plan: {
      name: `${style.name} (${Math.round(targets.calories_kcal)} kcal)`,
      description: `${style.description} Generated for ${targets.calories_kcal} kcal and ${targets.protein_min_g}–${targets.protein_max_g} g protein a day. Values are typical USDA reference values; review and edit anything before using it.`,
      notes: [
        "Nutrition values are calculated from USDA reference foods. Brands and recipes vary, so treat them as estimates.",
        "Season with herbs, spices, lemon, garlic and vinegar freely; they add very few calories.",
      ],
      days: [],
      meals,
    },
    gaps,
  };
}

/**
 * Make sure each must-have food appears at least once in the week: if one is missing, swap it in
 * for the slot where a fitting meal exists, on the day with the fewest must-haves.
 */
function ensureMustHaves(
  meals: ExtractedPlan["meals"],
  pools: Record<(typeof SLOTS)[number], BankMeal[]>,
  prefs: GeneratorPrefs,
  targets: Targets,
  gaps: string[],
) {
  const musts = prefs.must_have_foods ?? [];
  const textOf = (m: ExtractedPlan["meals"][number]) => [m.name, m.instructions ?? "", ...m.ingredients.map((i) => i.name)].join(" ");
  for (const food of musts) {
    if (meals.some((m) => mentionsFood(textOf(m), food))) continue;
    let placed = false;
    for (const slot of SLOTS) {
      const pick = pools[slot].find((b) => mentionsFood(mealText(b), food));
      if (!pick) continue;
      // Replace this slot on a day whose current meal holds no must-have food.
      const idx = meals.findIndex((m) => m.slot === slot && !musts.some((f) => mentionsFood(textOf(m), f)));
      if (idx < 0) continue;
      meals[idx] = toPlanMeal(pick, meals[idx].day_of_week, slot, prefs, targets);
      placed = true;
      break;
    }
    if (!placed) gaps.push(`No meal idea with ${food} fits your other preferences. Add one with ${food} on the review screen.`);
  }
}

function toPlanMeal(pick: BankMeal, day: number, slot: (typeof SLOTS)[number], prefs: GeneratorPrefs, targets: Targets): ExtractedPlan["meals"][number] {
  const factor = fitFactor(pick, targets.calories_kcal * SLOT_SHARE[slot]);
  return {
    day_of_week: day,
    slot,
    name: pick.name,
    scheduled_time: prefs.meal_times?.[slot] ?? null,
    instructions: pick.instructions,
    image_url: null,
    stated_kcal: null,
    stated_protein_g: null,
    ingredients: buildLines(pick, factor).map((l) => ({
      name: l.name, quantity: l.quantity, unit: l.unit, portion_text: l.portion_text ?? null, grams: l.grams ?? null,
      kcal: l.kcal, protein_g: l.protein_g, carbs_g: l.carbs_g, fat_g: l.fat_g,
      nutrition_source: l.nutrition_source, confidence: l.confidence, grocery_category: l.grocery_category ?? "other",
    })),
  };
}

export function libraryStyle(id: string): LibraryStyle | undefined {
  return LIBRARY.find((s) => s.id === id);
}
