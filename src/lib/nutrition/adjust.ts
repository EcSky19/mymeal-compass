/**
 * Daily adjustment engine (deterministic). After an unplanned meal or a bigger portion,
 * it proposes smaller portions for the meals still ahead so the day lands near the target.
 *
 * Rules:
 * - Only planned, not-yet-eaten meals change. Eaten, skipped and replaced meals and the
 *   weekly template are never touched.
 * - Protein-dense ingredients are protected; starches, fats and treats shrink first.
 * - No meal is removed, no ingredient drops below a set share of its plan, and the day
 *   never drops below the calorie floor. If that isn't enough, the user is told it's fine
 *   to be over today, without any suggestion to compensate.
 */
import { round1, sumNutrients } from "./calc";
import { activeLog, editPlannedMeal, EngineError, type DayMeal, type DayState, type TransitionResult } from "./engine";
import type { IngredientLine, Nutrients, Targets } from "./types";
import { normalizeUnit, unitDimension } from "./units";

export interface AdjustOptions {
  calorie_floor_kcal: number;
  /** Smallest share of a flexible ingredient to keep (0.6 = keep at least 60 %). */
  min_flex_factor: number;
  /** Smallest share of a protein-dense ingredient to keep. */
  min_protein_factor: number;
  /** Ignore overages smaller than this. */
  tolerance_kcal: number;
}

export const DEFAULT_ADJUST: AdjustOptions = { calorie_floor_kcal: 1200, min_flex_factor: 0.6, min_protein_factor: 0.85, tolerance_kcal: 60 };

export interface LineChange {
  line_id: string;
  name: string;
  from_quantity: number;
  to_quantity: number;
  unit: string;
  kcal_before: number;
  kcal_after: number;
}

export interface MealProposal {
  meal_id: string;
  name: string;
  slot: DayMeal["slot"];
  before: Nutrients;
  after: Nutrients;
  lines: IngredientLine[]; // proposed lines (same ids)
  changes: LineChange[];
}

export interface AdjustmentProposal {
  status: "adjust" | "on_track" | "room_left" | "nothing_left" | "over_no_room";
  target_kcal: number;
  consumed: Nutrients;
  remaining_planned: Nutrients;
  projected_before: Nutrients; // consumed + remaining planned, as is
  projected_after: Nutrients; // with the proposal applied
  protein_min_g: number;
  meals: MealProposal[];
  messages: string[];
}

const kcalOf = (lines: IngredientLine[]) => lines.reduce((a, l) => a + l.kcal, 0);

export function isProteinDense(l: Pick<IngredientLine, "kcal" | "protein_g">): boolean {
  return l.kcal > 0 && (l.protein_g * 4) / l.kcal >= 0.3;
}

/** Friendly quantity steps per unit so a proposal reads "4 oz", not "3.87 oz". */
export function quantityStep(unit: string): number {
  const u = normalizeUnit(unit);
  return u === "g" || u === "ml" ? 5 :
    u === "oz" || u === "fl oz" ? 0.5 :
    u === "lb" ? 0.05 :
    u === "kg" || u === "l" ? 0.05 :
    u === "cup" ? 0.25 :
    u === "tbsp" || u === "tsp" ? 0.5 :
    unitDimension(u) === "count" ? 0.5 : 0.25;
}

export function roundQuantity(q: number, unit: string): number {
  const step = quantityStep(unit);
  const r = Math.round(q / step) * step;
  return Math.max(step, Math.round(r * 1000) / 1000);
}

function scaleLineTo(l: IngredientLine, quantity: number): IngredientLine {
  const ratio = quantity / l.quantity;
  const r1 = (n: number) => Math.round(n * ratio * 10) / 10;
  return {
    ...l,
    quantity,
    portion_text: null,
    grams: l.grams == null ? l.grams : r1(l.grams),
    kcal: r1(l.kcal),
    protein_g: r1(l.protein_g),
    carbs_g: l.carbs_g === null ? null : r1(l.carbs_g),
    fat_g: l.fat_g === null ? null : r1(l.fat_g),
  };
}

/** Meals that may still change today. */
/** Planned meals not eaten yet. */
export function pendingMeals(state: DayState): DayMeal[] {
  return state.meals.filter((m) => m.status === "planned" && m.origin !== "unplanned" && !activeLog(state, m.id) && m.lines.length > 0);
}

/** Meals the engine may resize: pending, and not resized already (adjustments never compound). */
export function adjustableMeals(state: DayState): DayMeal[] {
  return pendingMeals(state).filter((m) => !m.adjusted);
}

function consumedOf(state: DayState): Nutrients {
  return sumNutrients(state.logs.filter((l) => !l.voided));
}

const roundN = (n: Nutrients): Nutrients => ({ kcal: round1(n.kcal), protein_g: round1(n.protein_g), carbs_g: n.carbs_g === null ? null : round1(n.carbs_g), fat_g: n.fat_g === null ? null : round1(n.fat_g) });

export function proposeAdjustment(state: DayState, targets: Targets, opts: Partial<AdjustOptions> = {}): AdjustmentProposal {
  const o = { ...DEFAULT_ADJUST, ...opts };
  const pending = pendingMeals(state);
  const meals = pending.filter((m) => !m.adjusted);
  const consumed = consumedOf(state);
  const remaining = sumNutrients(pending.map((m) => sumNutrients(m.lines)));
  const projected = sumNutrients([consumed, remaining]);
  const T = targets.calories_kcal;
  const base = {
    target_kcal: T,
    consumed: roundN(consumed),
    remaining_planned: roundN(remaining),
    projected_before: roundN(projected),
    protein_min_g: targets.protein_min_g,
  };
  const proteinNote = (p: number) =>
    p < targets.protein_min_g - 5 ? [`You'd be about ${Math.round(targets.protein_min_g - p)} g short of your protein minimum. A protein-rich snack (Greek yogurt, eggs, tuna, a protein shake) can help, if it suits you.`] : [];

  if (pending.length === 0) {
    const over = projected.kcal - T;
    return {
      ...base, status: "nothing_left", projected_after: roundN(projected), meals: [],
      messages: [
        over > o.tolerance_kcal
          ? `You've eaten about ${Math.round(over)} kcal more than your target today. That's okay: one day doesn't undo your progress. Just pick up your plan as usual tomorrow; there's no need to skip meals or exercise extra to make up for it.`
          : "Nothing left to adjust today.",
        ...proteinNote(projected.protein_g),
      ],
    };
  }

  const excess = projected.kcal - T;
  if (excess <= o.tolerance_kcal) {
    const room = -excess;
    return {
      ...base, status: room > 250 ? "room_left" : "on_track", projected_after: roundN(projected), meals: [],
      messages: [
        room > 250
          ? `Your remaining meals leave about ${Math.round(room)} kcal of room. No need to add food unless you're hungry.`
          : "You're on track. Your remaining meals fit today's target as planned.",
        ...proteinNote(projected.protein_g),
      ],
    };
  }

  // How much may be taken off without going below the floor.
  const allowed = Math.max(0, Math.min(excess, projected.kcal - o.calorie_floor_kcal));
  const flexKcal = meals.flatMap((m) => m.lines).filter((l) => !isProteinDense(l) && l.kcal >= 20).reduce((a, l) => a + l.kcal, 0);
  const protKcal = meals.flatMap((m) => m.lines).filter((l) => isProteinDense(l)).reduce((a, l) => a + l.kcal, 0);
  const flexFactor = flexKcal > 0 ? Math.max(o.min_flex_factor, 1 - allowed / flexKcal) : 1;
  const left = allowed - flexKcal * (1 - flexFactor);
  const protFactor = left > 1 && protKcal > 0 ? Math.max(o.min_protein_factor, 1 - left / protKcal) : 1;

  const proposals: MealProposal[] = [];
  for (const m of meals) {
    const changes: LineChange[] = [];
    const lines = m.lines.map((l) => {
      const factor = isProteinDense(l) ? protFactor : l.kcal >= 20 ? flexFactor : 1;
      if (factor >= 0.999) return l;
      const minFactor = isProteinDense(l) ? o.min_protein_factor : o.min_flex_factor;
      let q = roundQuantity(l.quantity * factor, l.unit);
      // Friendly rounding must never cut a food below its minimum share.
      if (q < l.quantity * minFactor - 1e-9) q = roundQuantity(l.quantity * factor, l.unit) + quantityStep(l.unit);
      if (q >= l.quantity) return l;
      const next = scaleLineTo(l, q);
      changes.push({ line_id: l.id, name: l.name, from_quantity: l.quantity, to_quantity: q, unit: l.unit, kcal_before: l.kcal, kcal_after: next.kcal });
      return next;
    });
    if (changes.length) {
      proposals.push({ meal_id: m.id, name: m.name, slot: m.slot, before: roundN(sumNutrients(m.lines)), after: roundN(sumNutrients(lines)), lines, changes });
    }
  }
  const saved = proposals.reduce((a, p) => a + (p.before.kcal - p.after.kcal), 0);
  const after = sumNutrients([consumed, ...pending.map((m) => sumNutrients(proposals.find((p) => p.meal_id === m.id)?.lines ?? m.lines))]);
  const stillOver = after.kcal - T;
  const messages: string[] = [];
  if (proposals.length === 0) {
    return {
      ...base, status: "over_no_room", projected_after: roundN(projected), meals: [],
      messages: [
        `You're about ${Math.round(excess)} kcal over your target if you eat the rest as planned. Your remaining meals are already small or already adjusted, so there's nothing sensible to trim. That's okay: one day doesn't undo your progress, and there's no need to skip meals or exercise extra.`,
        ...proteinNote(projected.protein_g),
      ],
    };
  }
  const names = proposals.map((p) => p.name).join(" and ");
  messages.push(`To stay close to ${Math.round(T)} kcal, ${names} ${proposals.length > 1 ? "get" : "gets"} slightly smaller portions (about ${Math.round(saved)} kcal less). Protein foods are kept as close to plan as possible.`);
  if (stillOver > o.tolerance_kcal) {
    messages.push(`You'd still be about ${Math.round(stillOver)} kcal over. That's fine: the app won't cut further, and there's no need to skip meals or exercise extra to make up for it.`);
  }
  messages.push(...proteinNote(after.protein_g));
  return { ...base, status: "adjust", projected_after: roundN(after), meals: proposals, messages };
}

/**
 * Apply the selected meals of a fresh proposal. Recomputed on the server at apply time,
 * so what is saved always matches the current day.
 */
export function applyAdjustment(state: DayState, targets: Targets, mealIds: string[], opts: Partial<AdjustOptions> = {}): TransitionResult {
  const proposal = proposeAdjustment(state, targets, opts);
  const chosen = proposal.meals.filter((m) => mealIds.includes(m.meal_id));
  if (chosen.length === 0) throw new EngineError("There's nothing to adjust for these meals any more. Refresh to see the latest suggestion.", "stale");
  let s = state;
  const changes: TransitionResult["changes"] = { meals: [], removedMealIds: [], logs: [], audit: [] };
  for (const p of chosen) {
    const r = editPlannedMeal(s, p.meal_id, { lines: p.lines });
    const adjusted = { ...r.changes.meals[0], adjusted: true };
    s = { ...r.state, meals: r.state.meals.map((m) => (m.id === adjusted.id ? adjusted : m)) };
    changes.meals.push(adjusted);
    changes.audit.push({ action: "adjust", daily_meal_id: p.meal_id, before: { planned: p.before }, after: { planned: p.after, changes: p.changes } });
  }
  return { state: s, changes };
}

export { kcalOf };
