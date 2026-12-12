/**
 * Natural-language food descriptions → structured items. This is the deterministic
 * parser used without AI and to re-total AI results against reference values.
 * "two slices of pepperoni pizza and a small Coke" → 2 slice pepperoni pizza + 1 small cola.
 */
import { gramsFor, matchReference, nutrientsForGrams, type ReferenceFood } from "../foods/reference";
import { round1, sumNutrients } from "../nutrition/calc";
import type { Confidence, GroceryCategory, Nutrients, NutritionSource } from "../nutrition/types";
import { categorizeIngredient } from "../nutrition/categorize";
import { normalizeUnit } from "../nutrition/units";

export interface ParsedFoodItem {
  name: string;
  quantity: number;
  unit: string;
  grams: number | null;
  kcal: number | null; // null = unknown, the user must fill it in
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  nutrition_source: NutritionSource;
  confidence: Confidence;
  grocery_category: GroceryCategory;
  reference_id: string | null;
  assumption: string | null;
}

export interface ParsedFood {
  items: ParsedFoodItem[];
  totals: Nutrients;
  complete: boolean; // every item has calories and protein
  confidence: Confidence;
  question: string | null; // a clarifying question for the user
  method: "reference" | "ai";
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  half: 0.5, quarter: 0.25, couple: 2, few: 3, some: 1, dozen: 12,
};

const UNIT_WORDS = new Set([
  "g", "gram", "grams", "kg", "oz", "ounce", "ounces", "lb", "lbs", "pound", "pounds", "ml", "l", "liter", "litre", "cup", "cups", "tbsp", "tablespoon", "tablespoons",
  "tsp", "teaspoon", "teaspoons", "fl oz", "slice", "slices", "piece", "pieces", "can", "cans", "bottle", "bottles", "glass", "glasses", "scoop", "scoops",
  "handful", "handfuls", "bowl", "bowls", "plate", "plates", "serving", "servings", "portion", "portions", "fillet", "fillets", "strip", "strips", "square", "squares",
  "bar", "bars", "bag", "bags", "container", "containers", "patty", "patties", "pint", "pints", "small", "medium", "large", "tall", "grande", "venti", "half",
]);

const FILLER = /^(?:i\s+(?:had|ate|drank|got|grabbed)|had|ate|drank|for\s+(?:breakfast|lunch|dinner|a snack)|this\s+(?:morning|afternoon|evening)|just|also|then|about|around|roughly|approximately|maybe)\s+/;

function cleanSegment(s: string): string {
  let t = s.toLowerCase().trim().replace(/[.!?]+$/, "");
  for (let i = 0; i < 4; i++) {
    const next = t.replace(FILLER, "").replace(/\s+(?:for\s+(?:breakfast|lunch|dinner|a snack)|today|tonight|this\s+\w+)$/, "").trim();
    if (next === t) break;
    t = next;
  }
  return t;
}

export function splitDescription(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/\s*(?:,|;|\n|\+|&|\band\b|\bwith\b|\bplus\b)\s*/i)
    .map(cleanSegment)
    .filter((s) => s && !/^(?:a|an|some|the)$/.test(s));
}

function parseQuantity(tokens: string[]): { quantity: number; used: number } {
  let i = 0;
  let q: number | null = null;
  const t0 = tokens[0];
  if (t0 === "half" && (tokens[1] === "a" || tokens[1] === "an")) return { quantity: 0.5, used: 2 };
  if (t0 === "half" && tokens[1] === "of" && (tokens[2] === "a" || tokens[2] === "an")) return { quantity: 0.5, used: 3 };
  if ((t0 === "a" || t0 === "an") && (tokens[1] === "couple" || tokens[1] === "few")) {
    return { quantity: NUMBER_WORDS[tokens[1]], used: tokens[2] === "of" ? 3 : 2 };
  }
  const num = (tok: string): number | null => {
    if (/^\d+(\.\d+)?$/.test(tok)) return Number(tok);
    const fr = tok.match(/^(\d+)\/(\d+)$/);
    if (fr && Number(fr[2])) return Number(fr[1]) / Number(fr[2]);
    if (tok === "½") return 0.5;
    if (tok === "¼") return 0.25;
    if (tok === "¾") return 0.75;
    return null;
  };
  while (i < tokens.length) {
    const n = num(tokens[i]) ?? (i === 0 ? NUMBER_WORDS[tokens[i]] ?? null : null);
    if (n == null) break;
    q = (q ?? 0) + n;
    i++;
    if (i === 1 && NUMBER_WORDS[tokens[0]] != null) break;
  }
  // "1 1/2", "two and a half" is split earlier, so mixed numbers only come as digits.
  return { quantity: q ?? 1, used: i };
}

export function parseSegment(segment: string): ParsedFoodItem {
  // "250g chicken" → "250 g chicken"
  const tokens = segment.replace(/(\d)([a-z])/g, "$1 $2").split(" ").filter(Boolean);
  const { quantity, used } = parseQuantity(tokens);
  let rest = tokens.slice(used);
  let unit: string | null = null;
  if (rest[0] === "fl" && rest[1] === "oz") {
    unit = "fl oz";
    rest = rest.slice(2);
  } else if (rest[0] && UNIT_WORDS.has(rest[0])) {
    unit = rest[0] === "half" ? "half" : normalizeUnit(rest[0]);
    rest = rest.slice(1);
  }
  if (rest[0] === "of") rest = rest.slice(1);
  // A size word after the unit ("2 slices large pizza") or before the food ("a large banana").
  if (!unit && ["small", "medium", "large"].includes(rest[0] ?? "")) {
    unit = rest[0];
    rest = rest.slice(1);
  }
  const foodText = rest.join(" ").trim() || segment;
  const match = matchReference(foodText);
  if (!match) {
    return {
      name: capitalize(foodText),
      quantity,
      unit: unit ?? "serving",
      grams: null,
      kcal: null,
      protein_g: null,
      carbs_g: null,
      fat_g: null,
      nutrition_source: "user",
      confidence: "low",
      grocery_category: categorizeIngredient(foodText),
      reference_id: null,
      assumption: "Not in the reference list. Enter calories and protein, or describe it differently.",
    };
  }
  return itemFromReference(match.food, quantity, unit ?? "default", capitalize(foodText));
}

export function itemFromReference(food: ReferenceFood, quantity: number, unit: string, displayName?: string): ParsedFoodItem {
  let grams = gramsFor(food, quantity, unit);
  let assumption: string | null = null;
  let fallback = false;
  const shownUnit = unit === "default" ? (food.units.piece != null || food.units.large != null ? "piece" : "serving") : unit;
  if (grams == null) {
    grams = quantity * (food.units.default ?? 100);
    assumption = `Assumed a typical ${unit} is about ${Math.round(food.units.default ?? 100)} g.`;
    fallback = true;
  } else if (unit === "default") {
    assumption = `Assumed a typical portion of about ${Math.round(food.units.default ?? 100)} g each.`;
  }
  const n = nutrientsForGrams(food, grams);
  return {
    name: displayName ?? food.name,
    quantity,
    unit: shownUnit,
    grams: Math.round(grams),
    ...n,
    nutrition_source: "usda",
    confidence: fallback ? "low" : "medium",
    grocery_category: food.category,
    reference_id: food.id,
    assumption: assumption ?? `${food.name}: typical values; brands and recipes vary.`,
  };
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function lowestConfidence(cs: Confidence[]): Confidence {
  if (cs.includes("low")) return "low";
  if (cs.includes("medium")) return "medium";
  return "high";
}

export function summarizeItems(items: ParsedFoodItem[], method: ParsedFood["method"], question: string | null = null): ParsedFood {
  const known = items.filter((i) => i.kcal != null);
  const totals = sumNutrients(known.map((i) => ({ kcal: i.kcal!, protein_g: i.protein_g ?? 0, carbs_g: i.carbs_g, fat_g: i.fat_g })));
  const complete = items.length > 0 && items.every((i) => i.kcal != null && i.protein_g != null);
  return {
    items,
    totals: { kcal: round1(totals.kcal), protein_g: round1(totals.protein_g), carbs_g: totals.carbs_g == null ? null : round1(totals.carbs_g), fat_g: totals.fat_g == null ? null : round1(totals.fat_g) },
    complete,
    confidence: lowestConfidence(items.map((i) => i.confidence)),
    question: question ?? (complete ? null : "Some items weren't recognised. Add their calories and protein, or describe them in more detail."),
    method,
  };
}

/** Deterministic parse: reference foods only. */
export function parseFoodText(text: string): ParsedFood {
  const items = splitDescription(text).slice(0, 20).map(parseSegment);
  return summarizeItems(items, "reference");
}
