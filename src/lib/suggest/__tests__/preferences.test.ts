import { describe, expect, it } from "vitest";
import { generatePlan, libraryStyle, mealText } from "../generate-plan";
import { MEAL_BANK } from "../meal-bank";
import { mentionsFood, methodsIn, usesAnyMethod } from "../methods";

const targets = { calories_kcal: 1800, protein_min_g: 110, protein_max_g: 140 };
const base = { allergens: [], excluded_ingredients: [], preferred_cuisines: [], liked_foods: [] };
const style = libraryStyle("high-protein")!;
const text = (m: { name: string; instructions?: string | null; ingredients: { name: string }[] }) =>
  [m.name, m.instructions ?? "", ...m.ingredients.map((i) => i.name)].join(" ");

describe("cooking method matching", () => {
  it("maps free text onto methods", () => {
    expect([...methodsIn("Air-frying")]).toEqual(["air-frying"]);
    expect([...methodsIn("stir-fry the vegetables")]).toEqual(["stir-frying"]);
    expect(methodsIn("Deep fried food").has("deep-frying")).toBe(true);
    expect(methodsIn("Oven-roasting").has("roasting")).toBe(true);
  });
  it("doesn't treat hard-boiled eggs as boiling", () => {
    expect(usesAnyMethod("serve with hard-boiled eggs", ["Boiling in plain water (except hard-boiled eggs)"])).toBe(false);
    expect(usesAnyMethod("boil the pasta", ["Boiling"])).toBe(true);
  });
  it("falls back to a word match for methods it doesn't know", () => {
    expect(usesAnyMethod("smoked salmon bagel", ["smoked"])).toBe(true);
  });
  it("matches singular and plural foods", () => {
    expect(mentionsFood("red lentil soup", "lentils")).toBe(true);
    expect(mentionsFood("two eggs", "egg")).toBe(true);
    expect(mentionsFood("chicken salad", "salmon")).toBe(false);
  });
});

describe("generated plans follow preferences", () => {
  it("never uses an avoided cooking method", () => {
    const avoid = ["Grilling", "Pan-searing"];
    const { plan } = generatePlan(targets, { ...base, avoid_cooking_methods: avoid }, { style });
    expect(plan.meals.length).toBeGreaterThan(20);
    for (const m of plan.meals) expect(usesAnyMethod(text(m), avoid)).toBe(false);
  });

  it("favours preferred cooking methods", () => {
    const count = (methods: string[]) =>
      generatePlan(targets, { ...base, cooking_methods: methods }, { style }).plan.meals.filter((m) => usesAnyMethod(text(m), ["Grilling"])).length;
    expect(count(["Grilling"])).toBeGreaterThanOrEqual(count([]));
  });

  it("leaves out disliked cuisines", () => {
    const asian = MEAL_BANK.filter((m) => m.cuisine === "asian").map((m) => m.name);
    const { plan } = generatePlan(targets, { ...base, disliked_cuisines: ["Thai"] }, { style });
    for (const m of plan.meals) expect(asian).not.toContain(m.name);
  });

  it("includes every must-have food at least once", () => {
    const musts = ["lentils", "salmon", "tofu"];
    for (const f of musts) expect(MEAL_BANK.some((b) => mentionsFood(mealText(b), f)), f).toBe(true);
    const { plan, gaps } = generatePlan(targets, { ...base, must_have_foods: musts }, { style });
    for (const f of musts) expect(plan.meals.some((m) => mentionsFood(text(m), f)), f).toBe(true);
    expect(gaps).toEqual([]);
  });

  it("says so when a must-have food can't fit", () => {
    const { gaps } = generatePlan(targets, { ...base, must_have_foods: ["dragonfruit"] }, { style });
    expect(gaps.join(" ")).toMatch(/dragonfruit/);
  });
});
