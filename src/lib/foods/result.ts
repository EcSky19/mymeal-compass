/**
 * Food search results, normalised to per-100 g values. Client-safe: the type-ahead in the
 * ingredient editor uses these helpers to show instant matches from the built-in reference
 * table and to turn a picked food into calories and macros for the chosen amount.
 */
import type { Confidence, GroceryCategory, Nutrients, NutritionSource } from "../nutrition/types";
import { gramsFor, searchReference, type ReferenceFood } from "./reference";

/** A food from any source, normalised to per-100 g values. */
export interface FoodResult {
  id: string; // "ref:egg", "usda:171287", "off:3017620422003"
  name: string;
  brand: string | null;
  source: NutritionSource;
  confidence: Confidence;
  per100g: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null };
  units: Record<string, number>;
  category: GroceryCategory;
  serving: { quantity: number; unit: string; grams: number } | null;
}

export function fromReference(r: ReferenceFood): FoodResult {
  const serving = r.units.default ? { quantity: 1, unit: "serving", grams: r.units.default } : null;
  return { id: `ref:${r.id}`, name: r.name, brand: null, source: "usda", confidence: "medium", per100g: r.per100g, units: r.units, category: r.category, serving };
}

/** Instant matches from the built-in reference table (no network). */
export function searchLocalFoods(q: string, limit = 5): FoodResult[] {
  const query = q.trim();
  if (query.length < 2) return [];
  return searchReference(query, limit).map(fromReference);
}

/** The amount to start from when a food is picked: one serving if known, else 100 g. */
export function defaultPortion(f: Pick<FoodResult, "serving">): { quantity: number; unit: string } {
  return f.serving ? { quantity: f.serving.quantity, unit: f.serving.unit } : { quantity: 100, unit: "g" };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Calories and macros for `quantity unit` of a food, or null when the unit can't be converted to grams. */
export function nutritionForPortion(f: Pick<FoodResult, "per100g" | "units">, quantity: number, unit: string): (Nutrients & { grams: number }) | null {
  if (!(quantity > 0)) return null;
  const grams = gramsFor({ units: f.units }, quantity, unit);
  if (grams == null || !(grams > 0)) return null;
  const k = grams / 100;
  const p = f.per100g;
  return {
    grams: Math.round(grams),
    kcal: r1(p.kcal * k),
    protein_g: r1(p.protein_g * k),
    carbs_g: p.carbs_g == null ? null : r1(p.carbs_g * k),
    fat_g: p.fat_g == null ? null : r1(p.fat_g * k),
  };
}
