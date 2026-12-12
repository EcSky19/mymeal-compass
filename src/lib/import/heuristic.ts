/**
 * Deterministic meal-plan parser used when no AI key is configured (and as a
 * cross-check when one is). Understands two common layouts:
 *
 *  A) Table rows:     "Grilled salmon 5 oz 290 31.5 g"     under "DINNER <dish> 593 kcal | 40.7 g"
 *  B) Bullet lines:   "- 5 oz grilled salmon (290 kcal, 31.5 g protein)"  under "Dinner: <dish>"
 *
 * Day headings: "Monday", "DAY 01 / MONDAY", "Day 1". Anything it cannot read is
 * reported in `unparsed` so the review screen can show it.
 */
import { categorizeIngredient } from "../nutrition/categorize";
import { parsePortion } from "../nutrition/units";
import type { MealSlot } from "../nutrition/types";
import { DAY_NAMES, type ExtractedIngredient, type ExtractedMeal, type ExtractedPlan } from "./schema";

const DAY_RE = new RegExp(`^(?:day\\s*0?(\\d)\\s*[/:\\-–]\\s*)?(${DAY_NAMES.join("|")})\\b`, "i");
const DAY_NUM_RE = /^day\s*0?([1-7])\b\s*[:.\-–]?\s*$/i;
const SLOT_WORDS: Record<string, MealSlot> = {
  breakfast: "breakfast",
  lunch: "lunch",
  snack: "snack",
  snacks: "snack",
  dinner: "dinner",
  supper: "dinner",
};
const SLOT_RE = /^(breakfast|lunch|snacks?|dinner|supper)\b[\s:\-–]*(.*)$/i;
const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const FRAC = "[½¼¾⅓⅔⅛]";
const PORTION = String.raw`(?:(?:\d+(?:\.\d+)?(?:\s*${FRAC})?|${FRAC})(?:\s*[–\-]\s*\d+(?:\.\d+)?)?|\d+\/\d+)\s*[A-Za-z]+(?:\s(?:oz|ounces?))?`;
const MEAL_TOTAL_RE = new RegExp(String.raw`^(.*?)\s+(${NUM})\s*kcal\s*(?:\||,|/|·)?\s*(?:(${NUM})\s*g(?:\s*protein)?)?\s*$`, "i");
const TABLE_ROW_RE = new RegExp(String.raw`^(.+?)\s+(${PORTION})\s+(${NUM})\s+(${NUM})\s*g$`);
const BULLET_ROW_RE = new RegExp(
  String.raw`^[-•*·]?\s*(${PORTION})\s+(?:of\s+)?(.+?)\s*[(\-–:,]\s*(${NUM})\s*kcal(?:[\s,;/|]+(${NUM})\s*g(?:\s*(?:protein|p))?)?(?:[\s,;/|]+(${NUM})\s*g\s*(?:carbs?|c))?(?:[\s,;/|]+(${NUM})\s*g\s*(?:fat|f))?\)?\s*$`,
  "i",
);
const DEFAULT_TIMES: Record<MealSlot, string> = { breakfast: "08:00", lunch: "12:30", snack: "15:30", dinner: "19:00", extra: "10:30" };

const num = (s: string | undefined) => (s === undefined ? null : Number(s.replace(/,/g, "")));

export interface HeuristicResult {
  plan: ExtractedPlan;
  unparsed: string[];
}

export function parseMealPlanText(text: string, fallbackName = "Imported meal plan"): HeuristicResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const meals: ExtractedMeal[] = [];
  const days = new Map<number, { title: string | null; stated_kcal: number | null; stated_protein_g: number | null }>();
  const notes: string[] = [];
  const unparsed: string[] = [];
  let day: number | null = null;
  let meal: ExtractedMeal | null = null;
  let afterDayHeading = 0;
  let name: string | null = null;
  let prev = "";

  const dayInfo = (d: number) => {
    if (!days.has(d)) days.set(d, { title: null, stated_kcal: null, stated_protein_g: null });
    return days.get(d)!;
  };

  for (const line of lines) {
    if (/^ingredient\s+portion/i.test(line) || /^day\s+calories\s+protein$/i.test(line)) continue;
    if (/^[A-Z][A-Z\s/&-]+\s\d+\s*\/\s*\d+$/.test(line)) continue; // page header "… 2 / 8"

    // Weekly summary row: "Monday Greek Mediterranean 1,740 kcal 127.7 g"
    const summary = line.match(new RegExp(String.raw`^(${DAY_NAMES.join("|")})\s+(.+?)\s+(${NUM})\s*kcal\s+(${NUM})\s*g$`, "i"));
    if (summary) {
      const d = DAY_NAMES.findIndex((n) => n.toLowerCase() === summary[1].toLowerCase()) + 1;
      Object.assign(dayInfo(d), { title: summary[2], stated_kcal: num(summary[3]), stated_protein_g: num(summary[4]) });
      continue;
    }

    const dm = line.match(DAY_RE);
    const dn = line.match(DAY_NUM_RE);
    if ((dm && line.length < 40 && !MEAL_TOTAL_RE.test(line)) || dn) {
      const d = dm ? DAY_NAMES.findIndex((n) => n.toLowerCase() === dm[2].toLowerCase()) + 1 : Number(dn![1]);
      if (d !== day) {
        day = d;
        meal = null;
        afterDayHeading = 0;
      }
      dayInfo(d);
      continue;
    }

    // Lines right after a day heading: optional title and stated totals.
    if (day !== null && !meal && afterDayHeading < 4) {
      const kcal = line.match(new RegExp(`^(${NUM})\\s*kcal$`, "i"));
      const prot = line.match(new RegExp(`^(${NUM})\\s*g\\s*protein$`, "i"));
      if (kcal) { dayInfo(day).stated_kcal = num(kcal[1]); afterDayHeading++; continue; }
      if (prot) { dayInfo(day).stated_protein_g = num(prot[1]); afterDayHeading++; continue; }
      if (!SLOT_RE.test(line) && !/\d/.test(line) && line.length < 60) {
        if (!dayInfo(day).title) dayInfo(day).title = line;
        afterDayHeading++;
        continue;
      }
    }

    const sm = line.match(SLOT_RE);
    if (sm && day !== null) {
      const slot = SLOT_WORDS[sm[1].toLowerCase()];
      let dish = sm[2].trim();
      let stated_kcal: number | null = null;
      let stated_protein: number | null = null;
      const tot = dish.match(MEAL_TOTAL_RE);
      if (tot) {
        dish = tot[1].trim();
        stated_kcal = num(tot[2]);
        stated_protein = num(tot[3]);
      }
      meal = {
        day_of_week: day,
        slot,
        name: dish || capitalize(slot),
        scheduled_time: DEFAULT_TIMES[slot],
        instructions: null,
        image_url: null,
        stated_kcal,
        stated_protein_g: stated_protein,
        ingredients: [],
      };
      meals.push(meal);
      continue;
    }

    if (meal) {
      const ing = parseIngredientLine(line);
      if (ing) {
        meal.ingredients.push(ing);
        continue;
      }
      if (/^(instructions?|method|preparation|directions?)\s*[:\-–]/i.test(line)) {
        meal.instructions = [meal.instructions, line.replace(/^[^:\-–]+[:\-–]\s*/, "")].filter(Boolean).join("\n");
        continue;
      }
    }

    if (/^[•\-*]\s+/.test(line) && !meal) {
      notes.push(line.replace(/^[•\-*]\s+/, ""));
      continue;
    }
    if (!name && day === null && /meal plan/i.test(line)) {
      // "Mediterranean" / "weight-loss meal plan" split across lines
      name = prev && !/\d/.test(prev) && prev.length < 30 && !/[/|]/.test(prev) ? `${prev} ${line}` : line;
      continue;
    }
    if (day === null) {
      prev = line;
      continue; // cover-page text
    }
    unparsed.push(line);
  }

  const plan: ExtractedPlan = {
    name: name ? capitalize(name) : fallbackName,
    description: null,
    notes,
    days: [...days.entries()].map(([d, v]) => ({ day_of_week: d, ...v })).sort((a, b) => a.day_of_week - b.day_of_week),
    meals,
  };
  return { plan, unparsed };
}

export function parseIngredientLine(line: string): ExtractedIngredient | null {
  const t = line.match(TABLE_ROW_RE);
  if (t) return build(t[1], t[2], num(t[3])!, num(t[4])!, null, null);
  const b = line.match(BULLET_ROW_RE);
  if (b) return build(b[2], b[1], num(b[3])!, num(b[4]) ?? 0, num(b[5]), num(b[6]));
  return null;
}

function build(rawName: string, portion: string, kcal: number, protein: number, carbs: number | null, fat: number | null): ExtractedIngredient | null {
  const p = parsePortion(portion);
  if (!p) return null;
  const name = rawName.replace(/^[-•*·]\s*/, "").trim();
  const grams = p.unit === "g" ? p.quantity : null;
  return {
    name,
    quantity: Math.round(p.quantity * 1000) / 1000,
    unit: p.unit,
    portion_text: p.text,
    grams,
    kcal,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    nutrition_source: "imported",
    confidence: p.approximate ? "medium" : "high",
    grocery_category: categorizeIngredient(name),
  };
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
