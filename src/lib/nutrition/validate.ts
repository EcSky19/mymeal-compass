/**
 * Deterministic validation of an extracted meal plan. Recomputes every meal and
 * day total from ingredient lines and compares with totals printed in the source.
 */
import type { ExtractedPlan } from "../import/schema";
import { DAY_NAMES } from "../import/schema";
import { atwaterKcal, round1, sumNutrients } from "./calc";

export type IssueSeverity = "error" | "warning" | "info";

export interface ValidationIssue {
  severity: IssueSeverity;
  code: string;
  message: string;
  day_of_week?: number;
  meal_index?: number;
  ingredient_index?: number;
}

export interface DayTotals {
  day_of_week: number;
  kcal: number;
  protein_g: number;
  stated_kcal: number | null;
  stated_protein_g: number | null;
  meal_count: number;
}

export interface PlanValidation {
  issues: ValidationIssue[];
  days: DayTotals[];
  average_kcal: number;
  average_protein_g: number;
  estimated_line_count: number;
  imported_line_count: number;
}

/** Tolerances: rounding in printed plans is normal, so only flag real gaps. */
const KCAL_TOLERANCE = 5; // kcal
const PROTEIN_TOLERANCE = 1; // g

export function validatePlan(plan: ExtractedPlan, targets?: { calories_kcal: number; protein_min_g: number; protein_max_g: number }): PlanValidation {
  const issues: ValidationIssue[] = [];
  let estimated = 0;
  let imported = 0;

  plan.meals.forEach((meal, mi) => {
    const where = `${DAY_NAMES[meal.day_of_week - 1]} ${meal.slot} (“${meal.name}”)`;
    if (meal.ingredients.length === 0) {
      issues.push({ severity: "error", code: "no_ingredients", message: `${where} has no ingredients.`, day_of_week: meal.day_of_week, meal_index: mi });
    }
    meal.ingredients.forEach((ing, ii) => {
      if (ing.nutrition_source === "imported") imported++;
      else estimated++;
      if (ing.kcal === 0 && !/water|tea|coffee|herb|spice|salt|pepper/i.test(ing.name)) {
        issues.push({ severity: "warning", code: "zero_kcal", message: `${where}: “${ing.name}” has 0 kcal.`, day_of_week: meal.day_of_week, meal_index: mi, ingredient_index: ii });
      }
      const atwater = atwaterKcal(ing);
      if (atwater !== null && ing.kcal > 20 && Math.abs(atwater - ing.kcal) / ing.kcal > 0.25) {
        issues.push({
          severity: "warning",
          code: "atwater_mismatch",
          message: `${where}: “${ing.name}” lists ${ing.kcal} kcal but its macros imply about ${Math.round(atwater)} kcal.`,
          day_of_week: meal.day_of_week, meal_index: mi, ingredient_index: ii,
        });
      }
      if (ing.protein_g * 4 > ing.kcal + 10) {
        issues.push({
          severity: "warning",
          code: "protein_exceeds_kcal",
          message: `${where}: “${ing.name}” has more protein (${ing.protein_g} g) than its ${ing.kcal} kcal allows.`,
          day_of_week: meal.day_of_week, meal_index: mi, ingredient_index: ii,
        });
      }
    });
    const totals = sumNutrients(meal.ingredients);
    if (meal.stated_kcal != null && Math.abs(totals.kcal - meal.stated_kcal) > KCAL_TOLERANCE) {
      issues.push({
        severity: "warning",
        code: "meal_kcal_mismatch",
        message: `${where}: ingredients add up to ${Math.round(totals.kcal)} kcal, but the document says ${meal.stated_kcal} kcal.`,
        day_of_week: meal.day_of_week, meal_index: mi,
      });
    }
    if (meal.stated_protein_g != null && Math.abs(totals.protein_g - meal.stated_protein_g) > PROTEIN_TOLERANCE) {
      issues.push({
        severity: "warning",
        code: "meal_protein_mismatch",
        message: `${where}: ingredients add up to ${round1(totals.protein_g)} g protein, but the document says ${meal.stated_protein_g} g.`,
        day_of_week: meal.day_of_week, meal_index: mi,
      });
    }
  });

  const days: DayTotals[] = [];
  for (let d = 1; d <= 7; d++) {
    const meals = plan.meals.filter((m) => m.day_of_week === d);
    const stated = plan.days.find((x) => x.day_of_week === d);
    if (meals.length === 0) {
      if (plan.meals.length > 0) issues.push({ severity: "info", code: "empty_day", message: `${DAY_NAMES[d - 1]} has no meals.`, day_of_week: d });
      continue;
    }
    const t = sumNutrients(meals.flatMap((m) => m.ingredients));
    const row: DayTotals = {
      day_of_week: d,
      kcal: round1(t.kcal),
      protein_g: round1(t.protein_g),
      stated_kcal: stated?.stated_kcal ?? null,
      stated_protein_g: stated?.stated_protein_g ?? null,
      meal_count: meals.length,
    };
    days.push(row);
    if (row.stated_kcal != null && Math.abs(row.kcal - row.stated_kcal) > KCAL_TOLERANCE) {
      issues.push({ severity: "warning", code: "day_kcal_mismatch", message: `${DAY_NAMES[d - 1]}: meals add up to ${Math.round(row.kcal)} kcal, but the document says ${row.stated_kcal} kcal.`, day_of_week: d });
    }
    if (row.stated_protein_g != null && Math.abs(row.protein_g - row.stated_protein_g) > PROTEIN_TOLERANCE) {
      issues.push({ severity: "warning", code: "day_protein_mismatch", message: `${DAY_NAMES[d - 1]}: meals add up to ${row.protein_g} g protein, but the document says ${row.stated_protein_g} g.`, day_of_week: d });
    }
    if (targets) {
      if (Math.abs(row.kcal - targets.calories_kcal) > targets.calories_kcal * 0.1) {
        issues.push({ severity: "info", code: "day_off_target", message: `${DAY_NAMES[d - 1]} totals ${Math.round(row.kcal)} kcal, more than 10% from your ${targets.calories_kcal} kcal target.`, day_of_week: d });
      }
      if (row.protein_g < targets.protein_min_g) {
        issues.push({ severity: "info", code: "day_low_protein", message: `${DAY_NAMES[d - 1]} has ${row.protein_g} g protein, below your ${targets.protein_min_g} g minimum.`, day_of_week: d });
      }
    }
  }

  if (plan.meals.some((m) => m.ingredients.some((i) => i.carbs_g === null || i.fat_g === null))) {
    issues.push({ severity: "info", code: "macros_missing", message: "Carbohydrate and fat values were not provided for some ingredients. Calories and protein are complete." });
  }

  const n = days.length || 1;
  return {
    issues,
    days,
    average_kcal: round1(days.reduce((a, d) => a + d.kcal, 0) / n),
    average_protein_g: round1(days.reduce((a, d) => a + d.protein_g, 0) / n),
    estimated_line_count: estimated,
    imported_line_count: imported,
  };
}
