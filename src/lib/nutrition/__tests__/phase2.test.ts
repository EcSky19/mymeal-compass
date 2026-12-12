import { describe, expect, it } from "vitest";
import { applyAdjustment, proposeAdjustment, roundQuantity } from "../adjust";
import { checkMeal, findAllergens, findExclusions } from "../allergens";
import { completeMeal, logUnplanned, type DayMeal, type DayState } from "../engine";
import {
  assessTargets, bmrMifflin, EMPTY_SCREENING, suggestionPolicy, suggestTargets, weightTrendWarning, type BodyProfile,
} from "../safety";
import type { IngredientLine } from "../types";

const TODAY = "2026-12-12";
const bob: BodyProfile = { sex: "male", birth_year: 1986, height_cm: 180, weight_kg: 95, activity_level: "light", goal: "weight_loss" };

describe("target calculator (Mifflin-St Jeor)", () => {
  it("computes resting energy for men and women", () => {
    expect(bmrMifflin({ sex: "male", age: 40, height_cm: 180, weight_kg: 95 })).toBe(10 * 95 + 6.25 * 180 - 5 * 40 + 5);
    expect(bmrMifflin({ sex: "female", age: 30, height_cm: 165, weight_kg: 70 })).toBe(700 + 1031.25 - 150 - 161);
  });

  it("suggests a moderate deficit and a protein range", () => {
    const r = suggestTargets(bob, EMPTY_SCREENING, TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.suggestion;
    expect(s.tdee).toBe(Math.round((950 + 1125 - 200 + 5) * 1.375)); // 2585
    expect(s.calories_kcal).toBe(Math.round((s.tdee - 500) / 10) * 10); // capped at 500 kcal
    expect(s.weekly_change_kg).toBeLessThan(0);
    expect(-s.weekly_change_kg).toBeLessThanOrEqual(95 * 0.01);
    // BMI 29.3 → actual weight used: 1.2–1.6 g/kg × 95
    expect(s.protein_min_g).toBe(115);
    expect(s.protein_max_g).toBe(150);
  });

  it("never goes below the floor without supervision", () => {
    const small: BodyProfile = { sex: "female", birth_year: 1960, height_cm: 152, weight_kg: 52, activity_level: "sedentary", goal: "weight_loss" };
    const r = suggestTargets(small, EMPTY_SCREENING, TODAY);
    expect(r.ok && r.suggestion.calories_kcal).toBe(1200);
  });

  it("reports what's missing", () => {
    const r = suggestTargets({ ...bob, height_cm: null, activity_level: null }, EMPTY_SCREENING, TODAY);
    expect(r).toEqual({ ok: false, missing: ["height", "activity level"] });
  });

  it("plans no deficit during pregnancy and uses 0.8 g/kg protein with kidney disease", () => {
    const female: BodyProfile = { sex: "female", birth_year: 1994, height_cm: 168, weight_kg: 72, activity_level: "light", goal: "weight_loss" };
    const p = suggestTargets(female, { ...EMPTY_SCREENING, pregnant_or_breastfeeding: true }, TODAY);
    expect(p.ok && p.suggestion.calories_kcal).toBe(p.ok ? Math.round(p.suggestion.tdee / 10) * 10 : 0);
    const k = suggestTargets(female, { ...EMPTY_SCREENING, kidney_disease: true }, TODAY);
    expect(k.ok && [k.suggestion.protein_min_g, k.suggestion.protein_max_g]).toEqual([60, 60]);
  });
});

describe("target safety checks", () => {
  const t = (calories_kcal: number) => ({ calories_kcal, protein_min_g: 100, protein_max_g: 130 });

  it("blocks under-18s and targets below the floor", () => {
    const teen = assessTargets(t(2000), { ...bob, birth_year: 2010 }, EMPTY_SCREENING, TODAY);
    expect(teen.blocked).toBe(true);
    expect(teen.issues[0].code).toBe("under_18");
    const low = assessTargets(t(1400), bob, EMPTY_SCREENING, TODAY);
    expect(low.issues.map((i) => i.code)).toContain("below_floor");
    expect(low.blocked).toBe(true);
  });

  it("allows a supervised low target with a warning", () => {
    const a = assessTargets(t(1400), bob, { ...EMPTY_SCREENING, medical_supervision: true }, TODAY);
    expect(a.blocked).toBe(false);
    expect(a.needs_acknowledgement).toBe(true);
  });

  it("warns when the pace is faster than 1 % of body weight a week", () => {
    const a = assessTargets(t(1650), bob, EMPTY_SCREENING, TODAY); // TDEE ≈ 2,585 → ≈ 0.85 kg/wk on 95 kg
    const b = assessTargets(t(1500), bob, EMPTY_SCREENING, TODAY); // ≈ 0.99 kg/wk, over the 0.95 kg cap
    expect(a.issues.some((i) => i.code === "fast_loss")).toBe(false);
    expect(b.issues.some((i) => i.code === "fast_loss")).toBe(true);
    expect(b.needs_acknowledgement).toBe(true);
  });

  it("derives condition-neutral AI rules from the screening", () => {
    const p = suggestionPolicy("female", { ...EMPTY_SCREENING, diabetes: true, eating_disorder_history: true });
    expect(p.min_flex_factor).toBe(0.8);
    expect(p.proactive_adjustments).toBe(false);
    expect(p.ai_rules.join(" ")).not.toMatch(/diabet|eating disorder|pregnan|kidney/i);
  });

  it("flags a weight trend faster than 1 % a week", () => {
    const w = (d: number, kg: number) => ({ date: `2026-11-${String(d).padStart(2, "0")}`, kg });
    expect(weightTrendWarning([w(1, 95), w(3, 94.8), w(8, 93.2), w(15, 91.4), w(22, 89.5)])).not.toBeNull();
    expect(weightTrendWarning([w(1, 95), w(3, 94.9), w(8, 94.4), w(15, 93.9), w(22, 93.4)])).toBeNull();
  });
});

describe("allergens and exclusions", () => {
  it("finds allergens with plurals and avoids common false alarms", () => {
    expect(findAllergens("Greek yogurt with walnuts", ["dairy", "tree_nuts"]).map((h) => h.allergen)).toEqual(["dairy", "tree_nuts"]);
    expect(findAllergens("2 eggs over easy", ["eggs"])).toHaveLength(1);
    expect(findAllergens("Roasted eggplant", ["eggs"])).toHaveLength(0);
    expect(findAllergens("Apple with peanut butter", ["dairy"])).toHaveLength(0);
    expect(findAllergens("Apple with peanut butter", ["peanuts"])).toHaveLength(1);
    expect(findAllergens("Hummus and veggies", ["sesame"])).toHaveLength(1);
    expect(findAllergens("Bulgur pilaf", ["gluten"])[0]?.term).toBe("bulgur");
    expect(findAllergens("Grilled shrimp", ["fish"])).toHaveLength(0);
  });

  it("matches exclusions as words", () => {
    expect(findExclusions("Overnight oats with berries", ["Oats"])).toEqual(["Oats"]);
    expect(findExclusions("Turkey breast sandwich", ["Turkey breast"])).toEqual(["Turkey breast"]);
    expect(findExclusions("Turkish köfte", ["Turkey breast"])).toEqual([]);
  });

  it("checks a whole meal", () => {
    const r = checkMeal({ name: "Salmon bowl", lines: [{ name: "Salmon" }, { name: "Rice" }] }, { allergens: ["fish"], excluded_ingredients: ["quinoa"] });
    expect(r.ok).toBe(false);
    expect(r.allergens[0].label).toBe("Fish");
  });
});

// ---------------------------------------------------------------------------
// Adjustment engine
// ---------------------------------------------------------------------------

let n = 0;
const nid = () => `id-${++n}`;
const line = (name: string, over: Partial<IngredientLine>): IngredientLine => ({
  id: name, name, quantity: 1, unit: "serving", kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, nutrition_source: "imported", confidence: "high", ...over,
});
const meal = (id: string, slot: DayMeal["slot"], lines: IngredientLine[]): DayMeal => ({
  id, slot, position: 0, name: id, scheduled_time: null, status: "planned", origin: "template", replaces_daily_meal_id: null, lines,
});
const targets = { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 };

function day(): DayState {
  return {
    meals: [
      meal("breakfast", "breakfast", [line("yogurt", { quantity: 1, unit: "cup", kcal: 170, protein_g: 23 }), line("honey", { quantity: 1, unit: "tsp", kcal: 21, protein_g: 0 })]),
      meal("lunch", "lunch", [line("chicken", { quantity: 5, unit: "oz", kcal: 235, protein_g: 44 }), line("rice", { quantity: 1, unit: "cup", kcal: 205, protein_g: 4.3 })]),
      meal("snack", "snack", [line("almonds", { quantity: 1, unit: "oz", kcal: 164, protein_g: 6 })]),
      meal("dinner", "dinner", [
        line("salmon", { quantity: 6, unit: "oz", kcal: 350, protein_g: 38 }),
        line("potatoes", { quantity: 200, unit: "g", kcal: 186, protein_g: 5 }),
        line("olive oil", { quantity: 2, unit: "tsp", kcal: 80, protein_g: 0 }),
        line("parsley", { quantity: 1, unit: "tbsp", kcal: 1, protein_g: 0.1 }),
      ]),
    ],
    logs: [],
  };
}

describe("daily adjustment engine", () => {
  it("is on track when the remaining plan fits", () => {
    expect(proposeAdjustment(day(), { ...targets, calories_kcal: 1450 }).status).toBe("on_track");
    expect(proposeAdjustment(day(), targets).status).toBe("room_left");
  });

  it("shrinks flexible foods in meals still ahead after an unplanned lunch", () => {
    let s = completeMeal(day(), "breakfast", [], nid).state;
    s = logUnplanned(s, { description: "Pizza", kcal: 900, protein_g: 36, carbs_g: null, fat_g: null, replaces_meal_id: "lunch", nutrition_source: "user", confidence: "medium" }, nid).state;
    const p = proposeAdjustment(s, targets);
    expect(p.status).toBe("adjust");
    const ids = p.meals.map((m) => m.meal_id);
    expect(ids).not.toContain("breakfast"); // eaten
    expect(ids).not.toContain("lunch"); // replaced
    const dinner = p.meals.find((m) => m.meal_id === "dinner")!;
    const salmon = dinner.lines.find((l) => l.name === "salmon")!;
    const potatoes = dinner.lines.find((l) => l.name === "potatoes")!;
    expect(salmon.quantity).toBeGreaterThanOrEqual(6 * 0.85 - 0.5); // protein protected
    expect(potatoes.quantity).toBeLessThan(200);
    expect(potatoes.quantity).toBeGreaterThanOrEqual(200 * 0.6);
    expect(potatoes.quantity % 5).toBe(0); // friendly rounding
    expect(dinner.lines.find((l) => l.name === "parsley")!.quantity).toBe(1); // tiny items untouched
    expect(p.projected_after.kcal).toBeLessThan(p.projected_before.kcal);
    expect(p.messages.join(" ")).not.toMatch(/you should skip|skip (your|a) meal/i);
  });

  it("never cuts below the floor, and says it's okay to be over", () => {
    let s = day();
    s = logUnplanned(s, { description: "Feast", kcal: 2500, protein_g: 60, carbs_g: null, fat_g: null, nutrition_source: "user", confidence: "low" }, nid).state;
    const p = proposeAdjustment(s, targets, { calorie_floor_kcal: 1200 });
    expect(p.status).toBe("adjust");
    expect(p.messages.join(" ")).toMatch(/no need to skip meals or exercise/);
    for (const m of p.meals) expect(m.after.kcal).toBeGreaterThanOrEqual(m.before.kcal * 0.6 - 1);
  });

  it("never shrinks the same meal twice", () => {
    let s = logUnplanned(day(), { description: "Feast", kcal: 1500, protein_g: 40, carbs_g: null, fat_g: null, nutrition_source: "user", confidence: "low" }, nid).state;
    const first = proposeAdjustment(s, targets);
    s = applyAdjustment(s, targets, first.meals.map((m) => m.meal_id)).state;
    expect(s.meals.filter((m) => m.adjusted).map((m) => m.id).sort()).toEqual(first.meals.map((m) => m.meal_id).sort());
    const second = proposeAdjustment(s, targets);
    expect(second.meals).toEqual([]);
    expect(second.status).toBe("over_no_room");
    expect(second.projected_before.kcal).toBeCloseTo(first.projected_after.kcal, 0);
    expect(second.messages.join(" ")).toMatch(/no need to skip meals or exercise/);
  });

  it("applies only the chosen meals as day-only edits", () => {
    let s = logUnplanned(day(), { description: "Cake", kcal: 600, protein_g: 6, carbs_g: null, fat_g: null, nutrition_source: "user", confidence: "low" }, nid).state;
    const p = proposeAdjustment(s, targets);
    const r = applyAdjustment(s, targets, ["dinner"]);
    s = r.state;
    expect(r.changes.audit.map((a) => a.action)).toEqual(["adjust"]);
    expect(r.changes.meals.map((m) => m.id)).toEqual(["dinner"]);
    expect(s.meals.find((m) => m.id === "dinner")!.lines).toEqual(p.meals.find((m) => m.meal_id === "dinner")!.lines.map((l, i) => ({ ...l, position: i })));
    expect(s.meals.find((m) => m.id === "lunch")!.lines).toEqual(day().meals[1].lines);
  });

  it("rounds quantities to friendly steps", () => {
    expect(roundQuantity(3.87, "oz")).toBe(4);
    expect(roundQuantity(143, "g")).toBe(145);
    expect(roundQuantity(0.6, "cup")).toBe(0.5);
    expect(roundQuantity(1.3, "large")).toBe(1.5);
    expect(roundQuantity(0.1, "tsp")).toBe(0.5);
  });
});

describe("unplanned logs with items", () => {
  it("totals itemised food and stores the items", () => {
    const r = logUnplanned(day(), {
      description: "Pizza and Coke", kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, nutrition_source: "usda", confidence: "medium",
      items: [
        { name: "Pepperoni pizza", quantity: 2, unit: "slice", kcal: 643.8, protein_g: 26.6, carbs_g: 71, fat_g: 27.8, nutrition_source: "usda", confidence: "medium" },
        { name: "Cola", quantity: 1, unit: "small", kcal: 184.5, protein_g: 0, carbs_g: 50.1, fat_g: 0, nutrition_source: "usda", confidence: "medium" },
      ],
    }, nid);
    const log = r.changes.logs[0];
    expect(log.kcal).toBe(828.3);
    expect(log.items).toHaveLength(2);
    expect(log.items[0].ingredient_id).toBeNull();
  });

  it("uses the items as replacement lines when eaten instead of a meal", () => {
    const r = logUnplanned(day(), {
      description: "Burrito bowl", kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, replaces_meal_id: "lunch", nutrition_source: "usda", confidence: "medium",
      items: [
        { name: "Chicken", quantity: 120, unit: "g", kcal: 198, protein_g: 37.2, carbs_g: 0, fat_g: 4.3, nutrition_source: "usda", confidence: "medium" },
        { name: "Rice", quantity: 1, unit: "cup", kcal: 205, protein_g: 4.3, carbs_g: 44.6, fat_g: 0.5, nutrition_source: "usda", confidence: "medium" },
      ],
    }, nid);
    const replacement = r.state.meals.find((m) => m.origin === "unplanned")!;
    expect(replacement.lines.map((l) => l.name)).toEqual(["Chicken", "Rice"]);
    expect(r.changes.logs[0].kcal).toBe(403);
  });
});
