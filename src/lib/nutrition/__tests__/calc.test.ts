import { describe, expect, it } from "vitest";
import { consumeMeal, plannedTotals, portionRatio, scaleLine, sumNutrients, summarizeDay } from "../calc";
import type { IngredientLine } from "../types";

const line = (id: string, over: Partial<IngredientLine>): IngredientLine => ({
  id,
  name: id,
  quantity: 1,
  unit: "serving",
  kcal: 0,
  protein_g: 0,
  carbs_g: null,
  fat_g: null,
  nutrition_source: "imported",
  confidence: "high",
  ...over,
});

// Monday lunch from the sample plan: 417 kcal | 37.8 g
const lunch = [
  line("chicken", { name: "Grilled chicken breast", quantity: 3.5, unit: "oz", kcal: 164, protein_g: 30.8 }),
  line("bulgur", { name: "Cooked bulgur", quantity: 0.75, unit: "cup", kcal: 113, protein_g: 4.2 }),
  line("broth", { quantity: 1, unit: "portion", kcal: 10, protein_g: 1.0 }),
  line("veg", { quantity: 1, unit: "cup", kcal: 40, protein_g: 1.5 }),
  line("oil", { quantity: 2, unit: "tsp", kcal: 80, protein_g: 0 }),
  line("lemon", { quantity: 1, unit: "portion", kcal: 10, protein_g: 0.3 }),
];

describe("planned totals", () => {
  it("sums ingredient lines", () => {
    expect(plannedTotals(lunch)).toEqual({ kcal: 417, protein_g: 37.8, carbs_g: null, fat_g: null });
  });
  it("keeps carbs/fat when every line has them", () => {
    const t = sumNutrients([
      { kcal: 100, protein_g: 5, carbs_g: 10, fat_g: 2 },
      { kcal: 50, protein_g: 1, carbs_g: 5, fat_g: 1 },
    ]);
    expect(t).toEqual({ kcal: 150, protein_g: 6, carbs_g: 15, fat_g: 3 });
  });
  it("marks carbs/fat unknown if any line lacks them", () => {
    const t = sumNutrients([
      { kcal: 100, protein_g: 5, carbs_g: 10, fat_g: 2 },
      { kcal: 50, protein_g: 1, carbs_g: null, fat_g: null },
    ]);
    expect(t.carbs_g).toBeNull();
    expect(t.fat_g).toBeNull();
  });
});

describe("portion adjustments", () => {
  const chicken = line("c", { quantity: 5, unit: "oz", kcal: 235, protein_g: 44 });

  it("scales 5 oz of chicken down to 3 oz", () => {
    const n = scaleLine(chicken, 3);
    expect(n.kcal).toBeCloseTo(141);
    expect(n.protein_g).toBeCloseTo(26.4);
  });
  it("converts units when the eaten amount is given in grams", () => {
    // 5 oz ≈ 141.75 g, so 70.87 g is half the portion
    expect(portionRatio(chicken, 70.87, "g")).toBeCloseTo(0.5, 3);
  });
  it("allows larger portions", () => {
    expect(scaleLine(chicken, 7.5).kcal).toBeCloseTo(352.5);
  });
  it("rejects negative quantities and incompatible units", () => {
    expect(() => scaleLine(chicken, -1)).toThrow();
    expect(() => scaleLine(chicken, 1, "cup")).toThrow();
  });
});

describe("consumeMeal", () => {
  it("defaults to the full planned meal", () => {
    const r = consumeMeal(lunch);
    expect(r.totals.kcal).toBe(417);
    expect(r.items.every((i) => i.ratio === 1)).toBe(true);
  });
  it("handles a partial portion and a deselected ingredient", () => {
    const r = consumeMeal(lunch, [
      { ingredient_id: "chicken", quantity: 2.1 }, // 60% of 3.5 oz
      { ingredient_id: "oil", quantity: 0 }, // skipped the oil
    ]);
    expect(r.totals.kcal).toBeCloseTo(417 - 164 * 0.4 - 80, 1);
    expect(r.totals.protein_g).toBeCloseTo(37.8 - 30.8 * 0.4, 1);
    expect(r.items.find((i) => i.ingredient_id === "oil")!.consumed_quantity).toBe(0);
  });
  it("throws on an unknown ingredient id", () => {
    expect(() => consumeMeal(lunch, [{ ingredient_id: "nope", quantity: 1 }])).toThrow();
  });
});

describe("summarizeDay", () => {
  const targets = { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 };

  it("reproduces the spec example: 500 + 850 consumed leaves 400 kcal", () => {
    const s = summarizeDay(
      [
        { status: "completed", planned: { kcal: 500, protein_g: 35, carbs_g: null, fat_g: null }, actual: { kcal: 500, protein_g: 35, carbs_g: null, fat_g: null } },
        { status: "replaced", planned: { kcal: 420, protein_g: 38, carbs_g: null, fat_g: null } },
        { status: "completed", planned: { kcal: 850, protein_g: 30, carbs_g: null, fat_g: null }, actual: { kcal: 850, protein_g: 30, carbs_g: null, fat_g: null } },
        { status: "planned", planned: { kcal: 220, protein_g: 14.5, carbs_g: null, fat_g: null } },
        { status: "planned", planned: { kcal: 593, protein_g: 40.7, carbs_g: null, fat_g: null } },
      ],
      [],
      targets,
    );
    expect(s.consumed.kcal).toBe(1350);
    expect(s.remaining_kcal).toBe(400);
    expect(s.over_kcal).toBe(0);
    expect(s.protein_remaining_min_g).toBe(50);
    expect(s.meals_total).toBe(4); // the replaced original does not count
    expect(s.meals_done).toBe(2);
    expect(s.completion_pct).toBe(50);
  });

  it("reports calories over target without negative remaining", () => {
    const s = summarizeDay([], [{ kcal: 1900, protein_g: 80, carbs_g: null, fat_g: null }], targets);
    expect(s.remaining_kcal).toBe(0);
    expect(s.over_kcal).toBe(150);
  });

  it("excludes skipped meals from the planned total", () => {
    const s = summarizeDay(
      [
        { status: "skipped", planned: { kcal: 200, protein_g: 5, carbs_g: 1, fat_g: 1 } },
        { status: "planned", planned: { kcal: 300, protein_g: 20, carbs_g: 1, fat_g: 1 } },
      ],
      [],
      targets,
    );
    expect(s.planned.kcal).toBe(300);
    expect(s.completion_pct).toBe(0);
  });
});
