import type { IngredientConsumption, IngredientLine, Nutrients, Targets } from "./types";
import { convert, normalizeUnit } from "./units";

export const ZERO: Nutrients = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

const EPS = 1e-6;

export function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function addNullable(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : a + b;
}

/** Sums nutrients. Carbs/fat become null if any part is unknown. */
export function sumNutrients(parts: Nutrients[]): Nutrients {
  return parts.reduce<Nutrients>(
    (acc, p) => ({
      kcal: acc.kcal + p.kcal,
      protein_g: acc.protein_g + p.protein_g,
      carbs_g: addNullable(acc.carbs_g, p.carbs_g),
      fat_g: addNullable(acc.fat_g, p.fat_g),
    }),
    { ...ZERO },
  );
}

export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: round1(n.kcal),
    protein_g: round1(n.protein_g),
    carbs_g: n.carbs_g === null ? null : round1(n.carbs_g),
    fat_g: n.fat_g === null ? null : round1(n.fat_g),
  };
}

export function scaleNutrients(n: Nutrients, ratio: number): Nutrients {
  if (!Number.isFinite(ratio) || ratio < 0) throw new Error("Invalid scale ratio");
  return {
    kcal: n.kcal * ratio,
    protein_g: n.protein_g * ratio,
    carbs_g: n.carbs_g === null ? null : n.carbs_g * ratio,
    fat_g: n.fat_g === null ? null : n.fat_g * ratio,
  };
}

/** Ratio of `quantity unit` to the line's planned quantity (e.g. 3 oz of a 5 oz line → 0.6). */
export function portionRatio(line: Pick<IngredientLine, "quantity" | "unit">, quantity: number, unit?: string): number {
  if (quantity < 0 || !Number.isFinite(quantity)) throw new Error("Quantity must be zero or more");
  if (line.quantity <= 0) throw new Error("Planned quantity must be positive");
  const inLineUnit = unit && normalizeUnit(unit) !== normalizeUnit(line.unit) ? convert(quantity, unit, line.unit) : quantity;
  return inLineUnit / line.quantity;
}

/** Nutrients for eating `quantity unit` of a planned line. */
export function scaleLine(line: IngredientLine, quantity: number, unit?: string): Nutrients {
  return scaleNutrients(line, portionRatio(line, quantity, unit));
}

export function plannedTotals(lines: IngredientLine[]): Nutrients {
  return roundNutrients(sumNutrients(lines));
}

export interface ConsumedItem extends Nutrients {
  /** null for items of an unplanned log (no planned ingredient behind them). */
  ingredient_id: string | null;
  name: string;
  planned_quantity: number;
  consumed_quantity: number; // in the line's unit
  unit: string;
  ratio: number;
}

export interface MealConsumption {
  items: ConsumedItem[];
  totals: Nutrients;
}

/**
 * Computes what was actually eaten from a planned meal. Lines without an entry
 * in `consumption` are assumed eaten in full (the plain "Mark as eaten" case).
 */
export function consumeMeal(lines: IngredientLine[], consumption: IngredientConsumption[] = []): MealConsumption {
  const byId = new Map(consumption.map((c) => [c.ingredient_id, c]));
  for (const c of consumption) {
    if (!lines.some((l) => l.id === c.ingredient_id)) {
      throw new Error(`Unknown ingredient ${c.ingredient_id}`);
    }
  }
  const ratios = lines.map((line) => {
    const c = byId.get(line.id);
    return c ? portionRatio(line, c.quantity, c.unit) : 1;
  });
  const items = lines.map<ConsumedItem>((line, i) => ({
    ingredient_id: line.id,
    name: line.name,
    planned_quantity: line.quantity,
    consumed_quantity: Math.round(line.quantity * ratios[i] * 100) / 100,
    unit: line.unit,
    ratio: ratios[i],
    ...roundNutrients(scaleNutrients(line, ratios[i])),
  }));
  // Totals come from unrounded values so per-line rounding never drifts the sum.
  const totals = roundNutrients(sumNutrients(lines.map((line, i) => scaleNutrients(line, ratios[i]))));
  return { items, totals };
}

export interface DayMealSummaryInput {
  status: string;
  planned: Nutrients;
  /** Actual nutrients of the active log, if any. */
  actual?: Nutrients | null;
}

export interface DaySummary {
  planned: Nutrients;
  consumed: Nutrients;
  remaining_kcal: number;
  over_kcal: number;
  protein_remaining_min_g: number;
  protein_remaining_max_g: number;
  completion_pct: number;
  meals_total: number;
  meals_done: number;
}

/**
 * Day totals. Replaced originals are excluded from the plan (their replacement counts instead).
 * Unplanned additions only add to consumption.
 */
export function summarizeDay(meals: DayMealSummaryInput[], unplanned: Nutrients[], targets: Targets): DaySummary {
  const active = meals.filter((m) => m.status !== "replaced");
  const planned = roundNutrients(sumNutrients(active.filter((m) => m.status !== "skipped").map((m) => m.planned)));
  const consumed = roundNutrients(
    sumNutrients([...meals.filter((m) => m.actual).map((m) => m.actual as Nutrients), ...unplanned]),
  );
  const done = active.filter((m) => ["completed", "partial", "modified"].includes(m.status)).length;
  const remaining = targets.calories_kcal - consumed.kcal;
  return {
    planned,
    consumed,
    remaining_kcal: Math.max(0, round1(remaining)),
    over_kcal: Math.max(0, round1(-remaining)),
    protein_remaining_min_g: Math.max(0, round1(targets.protein_min_g - consumed.protein_g)),
    protein_remaining_max_g: Math.max(0, round1(targets.protein_max_g - consumed.protein_g)),
    completion_pct: active.length ? Math.round((done / active.length) * 100) : 0,
    meals_total: active.length,
    meals_done: done,
  };
}

/** kcal implied by macros (Atwater 4/4/9). Null when carbs or fat are unknown. */
export function atwaterKcal(n: Nutrients): number | null {
  if (n.carbs_g === null || n.fat_g === null) return null;
  return n.protein_g * 4 + n.carbs_g * 4 + n.fat_g * 9;
}

export { EPS };
