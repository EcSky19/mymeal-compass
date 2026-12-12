import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { parseIngredientLine, parseMealPlanText } from "../heuristic";
import { validatePlan } from "../../nutrition/validate";
import { extractedPlanSchema } from "../schema";

const FIXTURE = path.join(__dirname, "../../../../tests/fixtures/sample-mediterranean-plan.pdf");

describe("ingredient line parsing", () => {
  it("parses table rows", () => {
    expect(parseIngredientLine("Grilled chicken breast 3 ½ oz 164 30.8 g")).toMatchObject({
      name: "Grilled chicken breast", quantity: 3.5, unit: "oz", kcal: 164, protein_g: 30.8, grocery_category: "meat_poultry",
    });
    expect(parseIngredientLine("Plain 2% Greek yogurt 1 cup 170 23.0 g")).toMatchObject({ name: "Plain 2% Greek yogurt", quantity: 1, unit: "cup" });
    expect(parseIngredientLine("Black olives 5–6 olives 30 0.2 g")).toMatchObject({ quantity: 5.5, unit: "olive", confidence: "medium" });
    expect(parseIngredientLine("Roasted potatoes (no added oil) 250 g 232 6.2 g")).toMatchObject({ grams: 250 });
  });
  it("parses bullet rows with macros", () => {
    expect(parseIngredientLine("- 5 oz grilled salmon (290 kcal, 31.5 g protein, 0 g carbs, 17 g fat)")).toMatchObject({
      name: "grilled salmon", quantity: 5, unit: "oz", kcal: 290, protein_g: 31.5, carbs_g: 0, fat_g: 17,
    });
  });
});

describe("sample Mediterranean PDF import", async () => {
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(FIXTURE)));
  const { text } = await extractText(pdf, { mergePages: true });
  const { plan, unparsed } = parseMealPlanText(text);

  it("extracts 7 days and 28 meals that pass the schema", () => {
    expect(extractedPlanSchema.safeParse(plan).success).toBe(true);
    expect(plan.meals).toHaveLength(28);
    expect(new Set(plan.meals.map((m) => m.day_of_week)).size).toBe(7);
    expect(unparsed).toEqual([]);
    expect(plan.name).toBe("Mediterranean weight-loss meal plan");
  });

  it("recomputed totals match the document for every meal and day", () => {
    const v = validatePlan(plan, { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 });
    expect(v.issues.filter((i) => i.severity !== "info")).toEqual([]);
    expect(v.days.map((d) => d.kcal)).toEqual([1740, 1750, 1734, 1766, 1769, 1744, 1753]);
    expect(v.days.every((d) => d.kcal === d.stated_kcal && d.protein_g === d.stated_protein_g)).toBe(true);
    expect(v.average_kcal).toBeCloseTo(1750.9, 1);
  });

  it("flags a discrepancy when a printed total is wrong", () => {
    const broken = structuredClone(plan);
    broken.meals[0].stated_kcal = 600;
    const v = validatePlan(broken);
    expect(v.issues.some((i) => i.code === "meal_kcal_mismatch")).toBe(true);
  });
});
