/**
 * Replacement options for one planned meal. Candidates come from the user's own plans and
 * favorites, the meal bank, and (optionally) AI ideas; every option passes the allergen
 * and exclusion guard and is re-totalled by code before it is shown.
 */
import { checkMeal, type AllergenHit } from "../nutrition/allergens";
import { round1, sumNutrients } from "../nutrition/calc";
import { adjustableMeals } from "../nutrition/adjust";
import type { DayState, DayMeal } from "../nutrition/engine";
import type { Confidence, IngredientLine, MealSlot, Nutrients, NutritionSource, Targets } from "../nutrition/types";
import { MEAL_BANK, buildLines, fitFactor, type Context } from "./meal-bank";

export type ReplacementSource = "plan" | "favorite" | "idea" | "ai";

export interface ReplacementOption {
  id: string;
  source: ReplacementSource;
  name: string;
  where: string | null;
  instructions: string | null;
  lines: Omit<IngredientLine, "id">[];
  totals: Nutrients;
  confidence: Confidence;
  nutrition_source: NutritionSource;
  fit: "great" | "good" | "ok";
  reason: string;
  serving_factor: number;
}

export interface Candidate {
  id: string;
  source: ReplacementSource;
  name: string;
  slot: MealSlot | null;
  where?: string | null;
  instructions?: string | null;
  lines: Omit<IngredientLine, "id">[];
  contexts?: Context[];
  scalable: boolean;
}

export interface Budget {
  kcal: number;
  protein_g: number;
}

/**
 * Calorie budget for the meal being replaced: its planned share, shifted by how far the day
 * is from target, kept within 60–130 % of the original.
 */
export function mealBudget(state: DayState, targets: Targets, meal: DayMeal): Budget {
  const planned = sumNutrients(meal.lines);
  const remaining = adjustableMeals(state);
  const consumed = sumNutrients(state.logs.filter((l) => !l.voided));
  const remainingKcal = remaining.reduce((a, m) => a + sumNutrients(m.lines).kcal, 0);
  const gap = targets.calories_kcal - (consumed.kcal + remainingKcal); // + room, − over
  const share = remainingKcal > 0 ? planned.kcal / remainingKcal : 1;
  const kcal = Math.min(planned.kcal * 1.3, Math.max(planned.kcal * 0.6, planned.kcal + gap * share));
  return { kcal: Math.round(kcal), protein_g: round1(planned.protein_g) };
}

function scaleLines(lines: Omit<IngredientLine, "id">[], f: number): Omit<IngredientLine, "id">[] {
  if (Math.abs(f - 1) < 0.01) return lines;
  const r = (n: number) => Math.round(n * f * 10) / 10;
  return lines.map((l) => ({
    ...l,
    quantity: Math.round(l.quantity * f * 100) / 100,
    portion_text: null,
    grams: l.grams == null ? l.grams : r(l.grams),
    kcal: r(l.kcal),
    protein_g: r(l.protein_g),
    carbs_g: l.carbs_g === null ? null : r(l.carbs_g),
    fat_g: l.fat_g === null ? null : r(l.fat_g),
  }));
}

function lowest(lines: { confidence: Confidence }[]): Confidence {
  if (lines.some((l) => l.confidence === "low")) return "low";
  if (lines.some((l) => l.confidence === "medium")) return "medium";
  return "high";
}

export interface RankInput {
  budget: Budget;
  context: Context;
  slot: MealSlot;
  prefs: { allergens: string[]; excluded_ingredients: string[]; liked_foods: string[] };
  excludeNames?: string[];
}

export interface Rejected {
  name: string;
  allergens: AllergenHit[];
  exclusions: string[];
}

/** Score, scale, guard and pick the best options. Always ≥ 3 when the bank allows. */
export function rankCandidates(cands: Candidate[], input: RankInput, limit = 5): { options: ReplacementOption[]; rejected: Rejected[] } {
  const rejected: Rejected[] = [];
  const seen = new Set((input.excludeNames ?? []).map((n) => n.toLowerCase()));
  const scored: { opt: ReplacementOption; score: number }[] = [];
  for (const c of cands) {
    const key = c.name.toLowerCase();
    if (seen.has(key) || c.lines.length === 0) continue;
    const check = checkMeal({ name: c.name, lines: c.lines }, input.prefs);
    if (!check.ok) {
      rejected.push({ name: c.name, allergens: check.allergens, exclusions: check.exclusions });
      continue;
    }
    seen.add(key);
    const base = sumNutrients(c.lines);
    if (base.kcal <= 0) continue;
    const factor = c.scalable ? Math.round(Math.min(1.25, Math.max(0.75, input.budget.kcal / base.kcal)) * 20) / 20 : 1;
    const lines = scaleLines(c.lines, factor);
    const totals = sumNutrients(lines);
    const kcalGap = Math.abs(totals.kcal - input.budget.kcal) / Math.max(1, input.budget.kcal);
    const proteinShort = Math.max(0, input.budget.protein_g - totals.protein_g) / Math.max(1, input.budget.protein_g);
    const contextBonus = c.contexts?.includes(input.context) ? 0.25 : c.source === "ai" ? 0.2 : 0;
    const slotBonus = c.slot === input.slot ? 0.1 : 0;
    const sourceBonus = input.context === "home" && (c.source === "plan" || c.source === "favorite") ? 0.15 : 0;
    const text = c.name.toLowerCase();
    const liked = input.prefs.liked_foods.some((f) => text.includes(f.toLowerCase().split(" ")[0])) ? 0.05 : 0;
    const score = contextBonus + slotBonus + sourceBonus + liked - kcalGap * 1.5 - proteinShort;
    const fit = kcalGap <= 0.1 && proteinShort <= 0.15 ? "great" : kcalGap <= 0.2 && proteinShort <= 0.3 ? "good" : "ok";
    const parts = [
      `${Math.round(totals.kcal)} kcal vs about ${input.budget.kcal} kcal available`,
      totals.protein_g >= input.budget.protein_g - 3 ? `keeps protein (${Math.round(totals.protein_g)} g)` : `${Math.round(totals.protein_g)} g protein, ${Math.round(input.budget.protein_g - totals.protein_g)} g less than planned`,
    ];
    if (factor !== 1) parts.push(`${factor}× serving`);
    scored.push({
      score,
      opt: {
        id: c.id,
        source: c.source,
        name: c.name,
        where: c.where ?? null,
        instructions: c.instructions ?? null,
        lines,
        totals: { kcal: round1(totals.kcal), protein_g: round1(totals.protein_g), carbs_g: totals.carbs_g === null ? null : round1(totals.carbs_g), fat_g: totals.fat_g === null ? null : round1(totals.fat_g) },
        confidence: lowest(lines),
        nutrition_source: c.source === "ai" ? "ai_estimate" : lines.every((l) => l.nutrition_source === lines[0].nutrition_source) ? lines[0].nutrition_source : "calculated",
        fit,
        reason: parts.join(" · "),
        serving_factor: factor,
      },
    });
  }
  scored.sort((a, b) => b.score - a.score);
  // Keep variety: at most two options from the same source.
  const out: ReplacementOption[] = [];
  const perSource: Record<string, number> = {};
  for (const s of scored) {
    if ((perSource[s.opt.source] ?? 0) >= 2 && scored.length - out.length > limit - out.length) continue;
    perSource[s.opt.source] = (perSource[s.opt.source] ?? 0) + 1;
    out.push(s.opt);
    if (out.length >= limit) break;
  }
  if (out.length < Math.min(3, scored.length)) {
    for (const s of scored) if (!out.includes(s.opt) && out.length < 3) out.push(s.opt);
  }
  return { options: out, rejected };
}

/** Meal-bank ideas for a slot and context, pre-scaled to the budget. */
export function bankCandidates(slot: MealSlot, context: Context, budget: Budget): Candidate[] {
  return MEAL_BANK.filter((m) => m.slots.includes(slot) || (slot === "extra" && m.slots.includes("snack")))
    .filter((m) => context === "home" || m.contexts.includes(context))
    .map((m) => ({
      id: `bank:${m.id}`,
      source: "idea" as const,
      name: m.name,
      slot,
      where: context === "home" ? null : m.where ?? null,
      instructions: m.instructions,
      lines: buildLines(m, fitFactor(m, budget.kcal, 0.6, 1.6)),
      contexts: m.contexts,
      scalable: false,
    }));
}
