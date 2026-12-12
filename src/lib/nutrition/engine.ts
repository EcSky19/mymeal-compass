/**
 * Pure state transitions for one day's meals and consumption logs.
 *
 * Services load a DayState from the database, apply one transition, and persist the
 * returned `changes`. Keeping the rules here (not in SQL) makes them unit-testable and
 * guarantees the UI, API and tests agree on what "complete", "undo" or "replace" mean.
 */
import { consumeMeal, EPS, plannedTotals, roundNutrients, sumNutrients, type ConsumedItem } from "./calc";
import type { IngredientConsumption, IngredientLine, MealSlot, MealStatus, Nutrients, NutritionSource, Confidence } from "./types";

export interface DayMeal {
  id: string;
  slot: MealSlot;
  position: number;
  name: string;
  scheduled_time: string | null;
  instructions?: string | null;
  image_url?: string | null;
  status: MealStatus;
  origin: "template" | "replacement" | "unplanned" | "moved" | "manual";
  replaces_daily_meal_id: string | null;
  lines: IngredientLine[];
  /** Already resized once today by the adjustment engine; it won't be shrunk again. */
  adjusted?: boolean;
}

export interface ConsumptionLog extends Nutrients {
  id: string;
  daily_meal_id: string | null;
  description: string | null;
  is_unplanned: boolean;
  items: ConsumedItem[];
  revision: number;
  voided: boolean;
  nutrition_source: NutritionSource;
  confidence: Confidence;
}

export interface DayState {
  meals: DayMeal[];
  logs: ConsumptionLog[];
}

export interface AuditEntry {
  action: string;
  daily_meal_id: string | null;
  before: unknown;
  after: unknown;
}

export interface Changes {
  meals: DayMeal[]; // inserted or updated (by id)
  removedMealIds: string[];
  logs: ConsumptionLog[]; // inserted or updated (by id)
  audit: AuditEntry[];
}

export interface TransitionResult {
  state: DayState;
  changes: Changes;
}

export class EngineError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

type IdFn = () => string;
const defaultId: IdFn = () => crypto.randomUUID();

function findMeal(state: DayState, mealId: string): DayMeal {
  const meal = state.meals.find((m) => m.id === mealId);
  if (!meal) throw new EngineError("Meal not found for this day", "not_found");
  return meal;
}

export function activeLog(state: DayState, mealId: string): ConsumptionLog | undefined {
  return state.logs.find((l) => l.daily_meal_id === mealId && !l.voided);
}

/** completed / partial / modified, from per-line ratios. */
export function deriveStatus(items: Pick<ConsumedItem, "ratio">[]): MealStatus {
  if (items.some((i) => i.ratio > 1 + EPS)) return "modified";
  if (items.some((i) => i.ratio < 1 - EPS)) return "partial";
  return "completed";
}

function replaceIn<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...list, item];
  const copy = list.slice();
  copy[idx] = item;
  return copy;
}

function emptyChanges(): Changes {
  return { meals: [], removedMealIds: [], logs: [], audit: [] };
}

/**
 * Mark a meal as eaten, optionally with per-ingredient quantities (0 = not eaten).
 * If the meal already has an active log it is edited in place (revision + 1), never duplicated.
 */
export function completeMeal(
  state: DayState,
  mealId: string,
  consumption: IngredientConsumption[] = [],
  newId: IdFn = defaultId,
): TransitionResult {
  const meal = findMeal(state, mealId);
  if (meal.status === "replaced") {
    throw new EngineError("This meal was replaced. Log the replacement meal instead, or revert the replacement.", "replaced");
  }
  if (meal.lines.length === 0) throw new EngineError("This meal has no ingredients to log", "empty");
  const { items, totals } = consumeMeal(meal.lines, consumption);
  if (items.every((i) => i.ratio === 0)) {
    throw new EngineError("Nothing selected as eaten. Use Skip meal instead.", "nothing_eaten");
  }
  const status = deriveStatus(items);
  const existing = activeLog(state, mealId);
  const log: ConsumptionLog = {
    id: existing?.id ?? newId(),
    daily_meal_id: meal.id,
    description: meal.name,
    is_unplanned: false,
    items,
    ...totals,
    revision: existing ? existing.revision + 1 : 1,
    voided: false,
    nutrition_source: "calculated",
    confidence: lowestConfidence(meal.lines),
  };
  const updatedMeal: DayMeal = { ...meal, status };
  const changes = emptyChanges();
  changes.logs.push(log);
  changes.meals.push(updatedMeal);
  changes.audit.push({
    action: existing ? "edit_log" : "complete",
    daily_meal_id: meal.id,
    before: { status: meal.status, log: existing ? summarizeLog(existing) : null },
    after: { status, log: summarizeLog(log) },
  });
  return {
    state: { meals: replaceIn(state.meals, updatedMeal), logs: replaceIn(state.logs, log) },
    changes,
  };
}

/** Undo a completion: voids the active log and returns the meal to planned. */
export function undoMeal(state: DayState, mealId: string): TransitionResult {
  const meal = findMeal(state, mealId);
  const existing = activeLog(state, mealId);
  if (!existing && meal.status !== "skipped") {
    throw new EngineError("Nothing to undo for this meal", "nothing_to_undo");
  }
  const changes = emptyChanges();
  let logs = state.logs;
  if (existing) {
    const voided = { ...existing, voided: true };
    logs = replaceIn(logs, voided);
    changes.logs.push(voided);
  }
  const updatedMeal: DayMeal = { ...meal, status: "planned" };
  changes.meals.push(updatedMeal);
  changes.audit.push({
    action: meal.status === "skipped" ? "unskip" : "undo",
    daily_meal_id: meal.id,
    before: { status: meal.status, log: existing ? summarizeLog(existing) : null },
    after: { status: "planned" },
  });
  return { state: { meals: replaceIn(state.meals, updatedMeal), logs }, changes };
}

export function skipMeal(state: DayState, mealId: string): TransitionResult {
  const meal = findMeal(state, mealId);
  if (activeLog(state, mealId)) throw new EngineError("This meal is logged as eaten. Undo it before skipping.", "logged");
  if (meal.status === "replaced") throw new EngineError("This meal was replaced", "replaced");
  const updatedMeal: DayMeal = { ...meal, status: "skipped" };
  const changes = emptyChanges();
  changes.meals.push(updatedMeal);
  changes.audit.push({ action: "skip", daily_meal_id: meal.id, before: { status: meal.status }, after: { status: "skipped" } });
  return { state: { ...state, meals: replaceIn(state.meals, updatedMeal) }, changes };
}

/** Change a meal's scheduled time on the same day. */
export function rescheduleMeal(state: DayState, mealId: string, time: string | null): TransitionResult {
  if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new EngineError("Time must be HH:MM", "invalid_time");
  const meal = findMeal(state, mealId);
  const updatedMeal: DayMeal = { ...meal, scheduled_time: time };
  const changes = emptyChanges();
  changes.meals.push(updatedMeal);
  changes.audit.push({ action: "reschedule", daily_meal_id: meal.id, before: { time: meal.scheduled_time }, after: { time } });
  return { state: { ...state, meals: replaceIn(state.meals, updatedMeal) }, changes };
}

export interface ReplacementInput {
  name: string;
  lines: Omit<IngredientLine, "id">[];
  instructions?: string | null;
  image_url?: string | null;
}

/**
 * Replace a planned meal. The original is kept (status "replaced") so it can be
 * restored; the replacement is a new meal in the same slot and time.
 */
export function replaceMeal(state: DayState, mealId: string, input: ReplacementInput, newId: IdFn = defaultId): TransitionResult {
  const meal = findMeal(state, mealId);
  if (activeLog(state, mealId)) throw new EngineError("This meal is logged as eaten. Undo it before replacing.", "logged");
  if (meal.status === "replaced") throw new EngineError("This meal was already replaced", "replaced");
  if (input.lines.length === 0) throw new EngineError("A replacement needs at least one ingredient", "empty");
  const replacement: DayMeal = {
    id: newId(),
    slot: meal.slot,
    position: meal.position,
    name: input.name,
    scheduled_time: meal.scheduled_time,
    instructions: input.instructions ?? null,
    image_url: input.image_url ?? null,
    status: "planned",
    origin: "replacement",
    replaces_daily_meal_id: meal.id,
    lines: input.lines.map((l, i) => ({ ...l, id: newId(), position: i })),
  };
  const original: DayMeal = { ...meal, status: "replaced" };
  const changes = emptyChanges();
  changes.meals.push(original, replacement);
  changes.audit.push({
    action: "replace",
    daily_meal_id: meal.id,
    before: { meal: meal.name, planned: plannedTotals(meal.lines) },
    after: { meal: replacement.name, planned: plannedTotals(replacement.lines), replacement_id: replacement.id },
  });
  return {
    state: { ...state, meals: [...replaceIn(state.meals, original), replacement] },
    changes,
  };
}

/** Remove a replacement and restore the original meal. Voids the replacement's log if any. */
export function revertReplacement(state: DayState, replacementId: string): TransitionResult {
  const replacement = findMeal(state, replacementId);
  if (replacement.origin !== "replacement" || !replacement.replaces_daily_meal_id) {
    throw new EngineError("This meal is not a replacement", "not_replacement");
  }
  const original = findMeal(state, replacement.replaces_daily_meal_id);
  const changes = emptyChanges();
  let logs = state.logs;
  const log = activeLog(state, replacementId);
  if (log) {
    const voided = { ...log, voided: true };
    logs = replaceIn(logs, voided);
    changes.logs.push(voided);
  }
  const restored: DayMeal = { ...original, status: "planned" };
  changes.meals.push(restored);
  changes.removedMealIds.push(replacement.id);
  changes.audit.push({
    action: "revert_replace",
    daily_meal_id: original.id,
    before: { meal: replacement.name },
    after: { meal: original.name },
  });
  return {
    state: { meals: replaceIn(state.meals, restored).filter((m) => m.id !== replacement.id), logs },
    changes,
  };
}

export interface UnplannedInput extends Nutrients {
  description: string;
  /** If set, this unplanned food was eaten instead of that planned meal. */
  replaces_meal_id?: string | null;
  nutrition_source: NutritionSource;
  confidence: Confidence;
  /** Itemised food (from natural-language logging). When given, totals are recomputed from it. */
  items?: Omit<IngredientLine, "id">[];
}

/** Log food that was not in the plan, either in addition to or instead of a planned meal. */
export function logUnplanned(state: DayState, input: UnplannedInput, newId: IdFn = defaultId): TransitionResult {
  if (!input.description.trim()) throw new EngineError("Describe what you ate", "invalid");
  if (input.items?.length) {
    input = { ...input, ...roundNutrients(sumNutrients(input.items)) };
  }
  if (input.kcal < 0 || input.protein_g < 0) throw new EngineError("Values cannot be negative", "invalid");
  const changes = emptyChanges();
  const meals = state.meals;
  let logs = state.logs;
  if (input.replaces_meal_id) {
    const r = replaceMeal(
      state,
      input.replaces_meal_id,
      {
        name: input.description,
        lines: input.items?.length ? input.items : [
          {
            name: input.description,
            quantity: 1,
            unit: "serving",
            kcal: input.kcal,
            protein_g: input.protein_g,
            carbs_g: input.carbs_g,
            fat_g: input.fat_g,
            nutrition_source: input.nutrition_source,
            confidence: input.confidence,
          },
        ],
      },
      newId,
    );
    const replacement = r.changes.meals[1];
    const unplannedMeal = { ...replacement, origin: "unplanned" as const };
    const c = completeMeal({ ...r.state, meals: replaceIn(r.state.meals, unplannedMeal) }, unplannedMeal.id, [], newId);
    const log = { ...c.changes.logs[0], is_unplanned: true, nutrition_source: input.nutrition_source, confidence: input.confidence };
    changes.meals.push(r.changes.meals[0], { ...unplannedMeal, status: "completed" });
    changes.logs.push(log);
    changes.audit.push(...r.changes.audit, { action: "log_unplanned", daily_meal_id: unplannedMeal.id, before: null, after: summarizeLog(log) });
    return { state: { meals: c.state.meals, logs: replaceIn(c.state.logs, log) }, changes };
  }
  const log: ConsumptionLog = {
    id: newId(),
    daily_meal_id: null,
    description: input.description,
    is_unplanned: true,
    items: (input.items ?? []).map((l) => ({
      ingredient_id: null,
      name: l.name,
      planned_quantity: l.quantity,
      consumed_quantity: l.quantity,
      unit: l.unit,
      ratio: 1,
      kcal: l.kcal,
      protein_g: l.protein_g,
      carbs_g: l.carbs_g,
      fat_g: l.fat_g,
    })),
    kcal: input.kcal,
    protein_g: input.protein_g,
    carbs_g: input.carbs_g,
    fat_g: input.fat_g,
    revision: 1,
    voided: false,
    nutrition_source: input.nutrition_source,
    confidence: input.confidence,
  };
  logs = [...logs, log];
  changes.logs.push(log);
  changes.audit.push({ action: "log_unplanned", daily_meal_id: null, before: null, after: summarizeLog(log) });
  return { state: { meals, logs }, changes };
}

/** Void an unplanned addition (not tied to a meal). */
export function voidLog(state: DayState, logId: string): TransitionResult {
  const log = state.logs.find((l) => l.id === logId && !l.voided);
  if (!log) throw new EngineError("Log entry not found", "not_found");
  if (log.daily_meal_id) return undoMeal(state, log.daily_meal_id);
  const voided = { ...log, voided: true };
  const changes = emptyChanges();
  changes.logs.push(voided);
  changes.audit.push({ action: "void_log", daily_meal_id: null, before: summarizeLog(log), after: null });
  return { state: { ...state, logs: replaceIn(state.logs, voided) }, changes };
}

export interface PlannedMealEdit {
  name?: string;
  instructions?: string | null;
  scheduled_time?: string | null;
  /** Full replacement of the ingredient lines (ids kept for existing lines). */
  lines?: IngredientLine[];
}

/**
 * Edit a planned (not yet logged) meal for this day only: swap ingredients, change
 * quantities or rename. The weekly template is never affected.
 */
export function editPlannedMeal(state: DayState, mealId: string, edit: PlannedMealEdit): TransitionResult {
  const meal = findMeal(state, mealId);
  if (activeLog(state, mealId)) throw new EngineError("This meal is logged as eaten. Undo it before editing the plan.", "logged");
  if (meal.status === "replaced") throw new EngineError("This meal was replaced", "replaced");
  if (edit.lines && edit.lines.length === 0) throw new EngineError("A meal needs at least one ingredient", "empty");
  if (edit.scheduled_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(edit.scheduled_time)) throw new EngineError("Time must be HH:MM", "invalid_time");
  const updated: DayMeal = {
    ...meal,
    name: edit.name?.trim() || meal.name,
    instructions: edit.instructions === undefined ? meal.instructions : edit.instructions,
    scheduled_time: edit.scheduled_time === undefined ? meal.scheduled_time : edit.scheduled_time,
    lines: edit.lines ? edit.lines.map((l, i) => ({ ...l, position: i })) : meal.lines,
  };
  const changes = emptyChanges();
  changes.meals.push(updated);
  changes.audit.push({
    action: "edit_plan",
    daily_meal_id: meal.id,
    before: { name: meal.name, planned: plannedTotals(meal.lines) },
    after: { name: updated.name, planned: plannedTotals(updated.lines) },
  });
  return { state: { ...state, meals: replaceIn(state.meals, updated) }, changes };
}

/** Scale every ingredient of a planned meal (serving size), keeping the template intact. */
export function scalePlannedMeal(state: DayState, mealId: string, factor: number): TransitionResult {
  if (!(factor > 0 && factor <= 10)) throw new EngineError("Serving size must be between 0 and 10×", "invalid");
  const meal = findMeal(state, mealId);
  const lines = meal.lines.map((l) => ({
    ...l,
    quantity: Math.round(l.quantity * factor * 1000) / 1000,
    grams: l.grams == null ? l.grams : Math.round(l.grams * factor * 10) / 10,
    portion_text: null,
    kcal: Math.round(l.kcal * factor * 10) / 10,
    protein_g: Math.round(l.protein_g * factor * 10) / 10,
    carbs_g: l.carbs_g === null ? null : Math.round(l.carbs_g * factor * 10) / 10,
    fat_g: l.fat_g === null ? null : Math.round(l.fat_g * factor * 10) / 10,
  }));
  return editPlannedMeal(state, mealId, { lines });
}

function lowestConfidence(lines: IngredientLine[]): Confidence {
  if (lines.some((l) => l.confidence === "low")) return "low";
  if (lines.some((l) => l.confidence === "medium")) return "medium";
  return "high";
}

function summarizeLog(log: ConsumptionLog) {
  return { id: log.id, kcal: log.kcal, protein_g: log.protein_g, revision: log.revision, voided: log.voided };
}
