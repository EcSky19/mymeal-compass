import { describe, expect, it } from "vitest";
import { defaultPortion, nutritionForPortion, searchLocalFoods } from "../result";
import { matchReference } from "../reference";
import { parseFoodText } from "../../logging/parse";

describe("food type-ahead helpers", () => {
  it("suggests roasted potatoes as the user types", () => {
    const names = searchLocalFoods("roasted pot").map((f) => f.name);
    expect(names[0]).toBe("Roasted potatoes (with oil)");
    expect(searchLocalFoods("r")).toEqual([]);
  });

  it("fills nutrition for the default portion and rescales with the amount", () => {
    const [food] = searchLocalFoods("roasted potatoes");
    const portion = defaultPortion(food);
    expect(portion).toEqual({ quantity: 1, unit: "serving" });
    const one = nutritionForPortion(food, portion.quantity, portion.unit)!;
    expect(one.grams).toBe(150);
    expect(one.kcal).toBeCloseTo(223.5, 1);
    const grams = nutritionForPortion(food, 200, "g")!;
    expect(grams.kcal).toBeCloseTo(298, 1);
    expect(grams.protein_g).toBeCloseTo(5, 1);
    expect(nutritionForPortion(food, 0, "g")).toBeNull();
  });

  it("uses 100 g when a food has no serving size", () => {
    expect(defaultPortion({ serving: null })).toEqual({ quantity: 100, unit: "g" });
    const n = nutritionForPortion({ per100g: { kcal: 50, protein_g: 1, carbs_g: null, fat_g: 2 }, units: {} }, 100, "g")!;
    expect(n).toMatchObject({ kcal: 50, protein_g: 1, carbs_g: null, fat_g: 2 });
    expect(nutritionForPortion({ per100g: { kcal: 50, protein_g: 1, carbs_g: null, fat_g: 2 }, units: {} }, 1, "serving")).toBeNull();
  });

  it("estimates free-text roasted potatoes, and keeps the no-oil version as plain potato", () => {
    const r = parseFoodText("1 serving roasted potatoes");
    expect(r.complete).toBe(true);
    expect(r.items[0].kcal).toBeGreaterThan(0);
    expect(matchReference("Roasted potatoes (no added oil)")?.food.id).toBe("potato");
  });
});
