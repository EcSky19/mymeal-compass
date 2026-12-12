/**
 * What to order at a place. Three kinds of recommendation, always labelled:
 *  - menu_published: an item from the place's real menu with nutrition the business published
 *  - menu_estimate:  an item from the real menu (pasted by the user, or found online with a source
 *                    link) with calories and protein estimated by the app
 *  - typical:        a common dish at this kind of place, built from USDA reference foods. It is
 *                    NOT confirmed on this menu, and the UI says so.
 * Every option passes the allergen and exclusion guard and is ranked against the meal's budget.
 */
import type { Confidence, IngredientLine, MealSlot, Nutrients, NutritionSource } from "../nutrition/types";
import { MEAL_BANK, buildLines, fitFactor } from "../suggest/meal-bank";
import { rankCandidates, type Budget, type Candidate } from "../suggest/replacements";
import type { Place } from "./types";

export type RecBasis = "menu_published" | "menu_estimate" | "typical";

export interface Recommendation {
  id: string;
  place_id: string;
  place_name: string;
  item_name: string;
  basis: RecBasis;
  lines: Omit<IngredientLine, "id">[];
  totals: Nutrients;
  confidence: Confidence;
  nutrition_source: NutritionSource;
  source_label: string;
  source_url: string | null;
  /** Only ever a price printed on a real menu; null otherwise. */
  price: string | null;
  modifications: string[];
  fit: "great" | "good" | "ok";
  reason: string;
}

export interface MenuItem {
  name: string;
  description: string | null;
  price_text: string | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  published: boolean; // nutrition published by the business
  confidence: Confidence;
  source_url: string | null;
  assumption: string | null;
}

interface Prefs {
  allergens: string[];
  excluded_ingredients: string[];
  liked_foods: string[];
}

/** Typical dishes per kind of place. Ids refer to the meal bank. */
const TYPICAL: { match: RegExp; ids: string[] }[] = [
  { match: /greek|mediterranean|turkish|middle_eastern|lebanese|falafel/, ids: ["souvlaki-plate", "grilled-chicken-salad", "kofte-bulgur", "falafel-plate", "sea-bass-bulgur", "salmon-potatoes", "chicken-hummus-wrap"] },
  { match: /mexican|burrito/, ids: ["burrito-bowl", "breakfast-burrito", "grilled-chicken-salad"] },
  { match: /steak/, ids: ["steak-sweet-potato", "steak-salad", "salmon-potatoes"] },
  { match: /seafood|fish/, ids: ["salmon-potatoes", "sea-bass-bulgur", "shrimp-pasta"] },
  { match: /italian|pizza/, ids: ["shrimp-pasta", "grilled-chicken-salad"] },
  { match: /asian|chinese|thai|japanese|sushi|poke|korean|vietnamese/, ids: ["salmon-rice-bowl", "tofu-stir-fry"] },
  { match: /deli|sandwich|bagel|cafe|coffee/, ids: ["turkey-sandwich", "chicken-hummus-wrap", "tuna-pita", "egg-bagel", "grilled-chicken-salad"] },
  { match: /grocery|supermarket|convenience|market/, ids: ["rotisserie-salad", "tuna-pita", "chickpea-salad", "chicken-hummus-wrap", "yogurt-bowl", "yogurt-granola-cup", "hummus-veg", "eggs-cucumber", "string-cheese-apple", "almonds-orange", "turkey-sandwich"] },
  { match: /fast_food|meal_takeaway|restaurant|salad|health/, ids: ["grilled-chicken-salad", "salmon-rice-bowl", "burrito-bowl", "chicken-hummus-wrap", "souvlaki-plate", "steak-salad"] },
];

export function typicalMealIds(place: Pick<Place, "types" | "name" | "type_label">): string[] {
  const hay = [...place.types, place.type_label ?? "", place.name].join(" ").toLowerCase().replace(/\s+/g, "_");
  const ids: string[] = [];
  for (const t of TYPICAL) if (t.match.test(hay)) for (const id of t.ids) if (!ids.includes(id)) ids.push(id);
  return ids;
}

function isGrocery(place: Pick<Place, "types">): boolean {
  return place.types.some((t) => /grocery|supermarket|convenience|market/.test(t));
}

/** Ordering tips from the dish itself. Plain suggestions, never claims about the menu. */
export function orderTips(name: string, lines: { name: string; kcal: number }[], grocery = false): string[] {
  const text = `${name} ${lines.map((l) => l.name).join(" ")}`.toLowerCase();
  const tips: string[] = [];
  if (grocery) {
    tips.push("Check the nutrition label; packaged values beat estimates.");
    return tips;
  }
  if (/fries|chips/.test(text)) tips.push("Swap fries for a side salad or vegetables.");
  if (/salad/.test(text)) tips.push("Ask for dressing on the side.");
  if (/olive oil|dressing|tahini|tzatziki|sauce|mayo|aioli/.test(text)) tips.push("Sauce or oil on the side, so you choose how much.");
  if (/rice|bulgur|pilaf|pasta|potato|bread|pita|tortilla|wrap/.test(text)) tips.push("Ask for a half portion of rice, bread or potatoes, or extra vegetables instead.");
  if (/fried|crispy|battered/.test(text)) tips.push("Ask for it grilled instead of fried.");
  if (/cheese|feta|cheddar/.test(text)) tips.push("Light on the cheese.");
  if (!tips.length) tips.push("Ask for extra vegetables if you're still hungry.");
  return tips.slice(0, 3);
}

function toRec(place: Place, o: ReturnType<typeof rankCandidates>["options"][number], extra: Partial<Recommendation> & Pick<Recommendation, "basis" | "source_label">): Recommendation {
  return {
    id: o.id,
    place_id: place.id,
    place_name: place.name,
    item_name: o.name,
    lines: o.lines,
    totals: o.totals,
    confidence: o.confidence,
    nutrition_source: o.nutrition_source,
    source_url: null,
    price: null,
    modifications: orderTips(o.name, o.lines, isGrocery(place)),
    fit: o.fit,
    reason: o.reason,
    ...extra,
  };
}

export interface RecInput {
  budget: Budget;
  slot: MealSlot;
  prefs: Prefs;
  max_kcal?: number | null;
  min_protein_g?: number | null;
}

function passesFilters(r: { totals: Nutrients }, i: RecInput): boolean {
  if (i.max_kcal != null && r.totals.kcal > i.max_kcal) return false;
  if (i.min_protein_g != null && r.totals.protein_g < i.min_protein_g) return false;
  return true;
}

/** Common dishes at this kind of place, sized to the budget. Labelled as not confirmed. */
export function typicalRecommendations(place: Place, i: RecInput, limit = 2): Recommendation[] {
  const ids = typicalMealIds(place);
  const grocery = isGrocery(place);
  const cands: Candidate[] = ids
    .map((id) => MEAL_BANK.find((m) => m.id === id))
    .filter((m): m is (typeof MEAL_BANK)[number] => Boolean(m))
    .map((m) => ({
      id: `typical:${place.id}:${m.id}`,
      source: "idea" as const,
      name: m.name,
      slot: m.slots.includes(i.slot) ? i.slot : m.slots[0],
      lines: buildLines(m, grocery ? 1 : fitFactor(m, i.budget.kcal, 0.75, 1.5)),
      contexts: m.contexts,
      scalable: false,
    }));
  const { options } = rankCandidates(cands, { budget: i.budget, context: grocery ? "grocery" : "restaurant", slot: i.slot, prefs: i.prefs }, 6);
  const label = grocery
    ? "Typical items at a grocery store, not checked against this store's stock. Values from USDA reference foods."
    : `A common dish at a ${place.type_label?.toLowerCase() ?? "place like this"}, not confirmed on this menu. Values from USDA reference foods.`;
  return options
    .map((o) => toRec(place, o, { basis: "typical", source_label: label }))
    .filter((r) => passesFilters(r, i))
    .slice(0, limit);
}

/** Rank real menu items (published or estimated nutrition). Items without numbers are skipped. */
export function menuRecommendations(place: Place, items: MenuItem[], i: RecInput, limit = 5): { recs: Recommendation[]; skipped: string[] } {
  const skipped: string[] = [];
  const byId = new Map<string, MenuItem>();
  const cands: Candidate[] = [];
  items.forEach((m, idx) => {
    if (m.kcal == null || m.protein_g == null || m.kcal <= 0) {
      skipped.push(m.name);
      return;
    }
    const id = `menu:${place.id}:${idx}`;
    byId.set(id, m);
    const source: NutritionSource = m.published ? "restaurant" : "ai_estimate";
    cands.push({
      id,
      source: "idea",
      name: m.name,
      slot: i.slot,
      instructions: m.description,
      lines: [{
        name: m.description ? `${m.name} (${m.description})`.slice(0, 200) : m.name,
        quantity: 1, unit: "serving", portion_text: "1 serving", grams: null,
        kcal: m.kcal, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g,
        nutrition_source: source, confidence: m.confidence, position: 0,
      }],
      contexts: ["restaurant", "takeout"],
      scalable: false,
    });
  });
  const { options } = rankCandidates(cands, { budget: i.budget, context: "restaurant", slot: i.slot, prefs: i.prefs }, Math.max(limit, cands.length));
  const recs = options
    .map((o) => {
      const m = byId.get(o.id)!;
      return toRec(place, o, {
        basis: m.published ? "menu_published" : "menu_estimate",
        nutrition_source: m.published ? "restaurant" : o.nutrition_source,
        source_label: m.published
          ? "Nutrition published by the restaurant."
          : `On the menu; calories and protein estimated by the app${m.assumption ? ` (${m.assumption})` : ""}.`,
        source_url: m.source_url,
        price: m.price_text,
      });
    })
    .filter((r) => passesFilters(r, i));
  // Verified nutrition first, then fit.
  recs.sort((a, b) => Number(b.basis === "menu_published") - Number(a.basis === "menu_published"));
  return { recs: recs.slice(0, limit), skipped };
}

const PRICE_RE = /(?:[$€£]\s?\d{1,3}(?:[.,]\d{2})?|\d{1,3}[.,]\d{2})\s*$/;

/** Split pasted menu text into items: "Chicken souvlaki plate – rice, salad $15.95". */
export function parseMenuText(text: string): { name: string; description: string | null; price_text: string | null }[] {
  const out: { name: string; description: string | null; price_text: string | null }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/^[\s•*\-–·]+/, "").replace(/\s+/g, " ").trim();
    if (line.length < 3 || !/[a-z]/i.test(line)) continue;
    const pm = line.match(PRICE_RE);
    const price_text = pm ? pm[0].trim().replace(/^(\d)/, "$$$1") : null;
    if (pm) line = line.slice(0, pm.index).replace(/[\s.…:|–-]+$/, "").trim();
    if (!line) continue;
    // A short all-caps line without a price is a section heading ("STARTERS").
    if (!price_text && line === line.toUpperCase() && line.split(" ").length <= 3) continue;
    const [name, ...rest] = line.split(/\s+[–—-]\s+|:\s+|\s+\|\s+/);
    out.push({ name: name.trim().slice(0, 120), description: rest.join(", ").trim().slice(0, 300) || null, price_text });
    if (out.length >= 60) break;
  }
  return out;
}
