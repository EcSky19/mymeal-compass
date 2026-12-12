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
import { MEAL_BANK, bankKcal, buildLines, fitFactor, fitsDiet, type BankMeal, type Cuisine, type Diet } from "./meal-bank";

export interface GeneratorPrefs {
  allergens: string[];
  excluded_ingredients: string[];
  preferred_cuisines: string[];
  liked_foods: string[];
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

const CUISINE_WORDS: Record<string, Cuisine> = {
  mediterranean: "mediterranean", greek: "mediterranean", turkish: "mediterranean", "middle eastern": "mediterranean", lebanese: "mediterranean",
  italian: "italian", mexican: "mexican", american: "american", japanese: "asian", chinese: "asian", korean: "asian", thai: "asian", asian: "asian", indian: "asian",
};

export function eligibleMeals(slot: MealSlot, prefs: GeneratorPrefs, diet: Diet, quickOnly: boolean): BankMeal[] {
  return MEAL_BANK.filter(
    (m) => m.slots.includes(slot) && fitsDiet(m, diet) && (!quickOnly || m.quick) &&
      checkMeal({ name: m.name, lines: buildLines(m) }, prefs).ok,
  );
}

function score(m: BankMeal, prefs: GeneratorPrefs, style: LibraryStyle, targets: Targets): number {
  const { kcal, protein_g } = bankKcal(m);
  const needDensity = (targets.protein_min_g * 4) / targets.calories_kcal; // share of kcal from protein needed
  const density = kcal > 0 ? (protein_g * 4) / kcal : 0;
  const cuisines = new Set(prefs.preferred_cuisines.map((c) => CUISINE_WORDS[c.toLowerCase()]).filter(Boolean));
  if (style.cuisine) cuisines.add(style.cuisine);
  const text = [m.name, ...m.parts.map((x) => x.ref)].join(" ").toLowerCase();
  const liked = prefs.liked_foods.filter((f) => text.includes(f.toLowerCase().split(" ")[0])).length;
  return (
    style.protein_weight * Math.min(density, 0.5) * (needDensity > 0.25 ? 2 : 1) +
    (cuisines.has(m.cuisine) ? 0.25 : 0) +
    Math.min(liked, 3) * 0.05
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
      const factor = fitFactor(pick, targets.calories_kcal * SLOT_SHARE[slot]);
      meals.push({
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
      });
    }
  }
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

export function libraryStyle(id: string): LibraryStyle | undefined {
  return LIBRARY.find((s) => s.id === id);
}
