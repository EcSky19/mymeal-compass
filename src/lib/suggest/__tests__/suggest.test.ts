import { describe, expect, it } from "vitest";
import { matchReference, gramsFor, referenceFood } from "@/lib/foods/reference";
import { parseFoodText, splitDescription } from "@/lib/logging/parse";
import { checkMeal } from "@/lib/nutrition/allergens";
import { validatePlan } from "@/lib/nutrition/validate";
import { generatePlan, LIBRARY, libraryStyle } from "../generate-plan";
import { MEAL_BANK, buildLines, fitsDiet } from "../meal-bank";
import { bankCandidates, mealBudget, rankCandidates } from "../replacements";
import type { DayState } from "@/lib/nutrition/engine";

describe("reference foods", () => {
  it("matches the most specific alias", () => {
    expect(matchReference("two slices of pepperoni pizza")?.food.id).toBe("pizza-pepperoni");
    expect(matchReference("pizza")?.food.id).toBe("pizza-cheese");
    expect(matchReference("diet coke")?.food.id).toBe("diet-cola");
    expect(matchReference("greek yogurt")?.food.id).toBe("greek-yogurt-nonfat");
    expect(matchReference("unicorn steak tartare")?.food.id).toBe("steak");
    expect(matchReference("dragonfruit sorbet")).toBeNull();
  });

  it("resolves grams for mass, count and volume units", () => {
    const egg = referenceFood("egg");
    expect(gramsFor(egg, 2, "large")).toBe(100);
    expect(gramsFor(referenceFood("chicken-breast"), 4, "oz")).toBeCloseTo(113.4, 1);
    expect(gramsFor(referenceFood("rice-white"), 0.5, "cup")).toBe(79);
    expect(gramsFor(referenceFood("olive-oil"), 1, "tbsp")).toBe(13.5);
  });
});

describe("plain-language food parsing", () => {
  it("splits descriptions into items", () => {
    expect(splitDescription("I had two slices of pepperoni pizza and a small Coke for lunch")).toEqual(["two slices of pepperoni pizza", "a small coke"]);
    expect(splitDescription("eggs, toast with butter")).toEqual(["eggs", "toast", "butter"]);
  });

  it("estimates pizza and a small Coke from reference values", () => {
    const r = parseFoodText("two slices of pepperoni pizza and a small Coke");
    expect(r.items).toHaveLength(2);
    const [pizza, coke] = r.items;
    expect(pizza).toMatchObject({ quantity: 2, unit: "slice", grams: 222, reference_id: "pizza-pepperoni", nutrition_source: "usda" });
    expect(pizza.kcal).toBeCloseTo(643.8, 1);
    expect(coke).toMatchObject({ quantity: 1, unit: "small", grams: 473 });
    expect(r.complete).toBe(true);
    expect(r.totals.kcal).toBeCloseTo(pizza.kcal! + coke.kcal!, 1);
  });

  it("handles fractions, grams and size words", () => {
    const r = parseFoodText("half a cup of rice, 150g grilled chicken, a large banana");
    expect(r.items.map((i) => [i.reference_id, i.quantity, i.unit])).toEqual([
      ["rice-white", 0.5, "cup"], ["chicken-breast", 150, "g"], ["banana", 1, "large"],
    ]);
  });

  it("leaves unknown foods for the user to fill in", () => {
    const r = parseFoodText("a bowl of mystery stew");
    expect(r.items[0].kcal).toBeNull();
    expect(r.complete).toBe(false);
    expect(r.question).toBeTruthy();
  });
});

const bobPrefs = {
  allergens: [] as string[],
  excluded_ingredients: ["Oats", "Cottage cheese", "Turkey breast", "Turkey meatballs", "Quinoa", "Almond butter"],
  preferred_cuisines: ["Greek", "Turkish", "Mediterranean"],
  liked_foods: ["Greek yogurt", "Salmon", "Bulgur"],
};
const targets = { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 };

describe("plan generator", () => {
  it("builds 7 days × 4 meals within about 10 % of the target", () => {
    for (const style of LIBRARY) {
      const { plan } = generatePlan(targets, bobPrefs, { style });
      expect(plan.meals).toHaveLength(28);
      for (let d = 1; d <= 7; d++) {
        const kcal = plan.meals.filter((m) => m.day_of_week === d).flatMap((m) => m.ingredients).reduce((a, i) => a + i.kcal, 0);
        expect(Math.abs(kcal - 1750) / 1750).toBeLessThan(0.1);
      }
      expect(validatePlan(plan, targets).issues.filter((i) => i.severity === "error")).toEqual([]);
    }
  });

  it("never includes allergens, exclusions or foods outside the diet", () => {
    const prefs = { ...bobPrefs, allergens: ["dairy", "tree_nuts", "fish"] };
    const { plan } = generatePlan(targets, prefs, { style: libraryStyle("high-protein")! });
    for (const m of plan.meals) expect(checkMeal({ name: m.name, lines: m.ingredients }, prefs).ok).toBe(true);
    const veg = generatePlan(targets, bobPrefs, { style: libraryStyle("vegetarian")! }).plan;
    for (const m of veg.meals) expect(m.ingredients.some((i) => /chicken|beef|steak|salmon|cod|tuna|shrimp|turkey|bass/i.test(i.name))).toBe(false);
  });

  it("avoids repeating a meal on consecutive days", () => {
    const { plan } = generatePlan(targets, bobPrefs, { style: libraryStyle("mediterranean")! });
    for (let d = 2; d <= 7; d++) {
      for (const slot of ["breakfast", "lunch", "dinner"]) {
        const a = plan.meals.find((m) => m.day_of_week === d - 1 && m.slot === slot)?.name;
        const b = plan.meals.find((m) => m.day_of_week === d && m.slot === slot)?.name;
        expect(a).not.toBe(b);
      }
    }
  });

  it("reports gaps when nothing fits", () => {
    const prefs = { ...bobPrefs, allergens: ["dairy", "eggs", "wheat", "peanuts", "tree_nuts", "soy", "sesame", "fish"] };
    const { gaps } = generatePlan(targets, prefs, { style: libraryStyle("vegan")! });
    expect(gaps.length).toBeGreaterThan(0);
  });

  it("every bank meal fits its declared diet", () => {
    for (const m of MEAL_BANK) {
      const names = buildLines(m).map((l) => l.name).join(" ").replace(/peanut butter|almond butter/gi, "");
      if (fitsDiet(m, "vegetarian")) expect(names).not.toMatch(/chicken|beef|steak|salmon|cod|tuna|shrimp|turkey|bacon|bass/i);
      if (fitsDiet(m, "vegan")) expect(names).not.toMatch(/egg|yogurt|milk|cheese|feta|honey|whey|butter/i);
    }
  });
});

describe("replacement ranking", () => {
  const state: DayState = {
    meals: [{
      id: "dinner", slot: "dinner", position: 0, name: "Grilled salmon", scheduled_time: null, status: "planned", origin: "template", replaces_daily_meal_id: null,
      lines: [{ id: "s", name: "Salmon", quantity: 6, unit: "oz", kcal: 350, protein_g: 38, carbs_g: 0, fat_g: 21, nutrition_source: "imported", confidence: "high" },
        { id: "p", name: "Potatoes", quantity: 200, unit: "g", kcal: 186, protein_g: 5, carbs_g: 42, fat_g: 0, nutrition_source: "imported", confidence: "high" }],
    }],
    logs: [],
  };

  it("sizes the budget from the meal and the rest of the day", () => {
    const b = mealBudget(state, { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 }, state.meals[0]);
    expect(b.kcal).toBe(Math.round(536 * 1.3)); // lots of room → capped at 130 %
    expect(b.protein_g).toBe(43);
  });

  it("returns at least three guarded options for every context", () => {
    for (const context of ["home", "work", "traveling", "restaurant", "grocery", "takeout"] as const) {
      const budget = { kcal: 550, protein_g: 40 };
      const { options } = rankCandidates(bankCandidates("dinner", context, budget).concat(bankCandidates("lunch", context, budget)), {
        budget, context, slot: "dinner", prefs: { ...bobPrefs, allergens: ["peanuts"] }, excludeNames: ["Grilled salmon"],
      });
      expect(options.length).toBeGreaterThanOrEqual(3);
      for (const o of options) expect(checkMeal({ name: o.name, lines: o.lines }, { allergens: ["peanuts"], excluded_ingredients: bobPrefs.excluded_ingredients }).ok).toBe(true);
    }
  });

  it("drops options with allergens and reports them", () => {
    const budget = { kcal: 450, protein_g: 30 };
    const { options, rejected } = rankCandidates(bankCandidates("breakfast", "home", budget), { budget, context: "home", slot: "breakfast", prefs: { allergens: ["eggs", "dairy"], excluded_ingredients: [], liked_foods: [] } });
    expect(rejected.length).toBeGreaterThan(0);
    expect(options.every((o) => !/egg|yogurt|cheese|milk/i.test(o.lines.map((l) => l.name).join(" ")))).toBe(true);
  });

  it("scales plan meals toward the budget within 75–125 %", () => {
    const budget = { kcal: 400, protein_g: 30 };
    const { options } = rankCandidates([{ id: "plan:x", source: "plan", name: "Big bowl", slot: "lunch", lines: [{ name: "Chicken", quantity: 200, unit: "g", kcal: 330, protein_g: 62, carbs_g: 0, fat_g: 7, nutrition_source: "imported", confidence: "high" }, { name: "Rice", quantity: 1.5, unit: "cup", kcal: 308, protein_g: 6, carbs_g: 67, fat_g: 1, nutrition_source: "imported", confidence: "high" }], scalable: true }], { budget, context: "home", slot: "lunch", prefs: { allergens: [], excluded_ingredients: [], liked_foods: [] } });
    expect(options[0].serving_factor).toBe(0.75);
    expect(options[0].totals.kcal).toBeCloseTo(638 * 0.75, 0);
  });
});
