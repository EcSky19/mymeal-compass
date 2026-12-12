import "server-only";
import { withUser } from "../db/client";
import { features } from "../env";
import { HttpError } from "../api";
import { localToday } from "../dates";
import { estimateMenuWithAI, lookupMenuWithAI } from "../ai/menu";
import { parseFoodText } from "../logging/parse";
import { pendingMeals } from "../nutrition/adjust";
import { sumNutrients, round1 } from "../nutrition/calc";
import type { MealSlot } from "../nutrition/types";
import { geocode, placesMode, searchPlaces } from "../places/google";
import { menuRecommendations, parseMenuText, typicalRecommendations, type MenuItem, type RecInput, type Recommendation } from "../places/recommend";
import { category, filterPlaces, validLatLng, type LatLng, type Place, type TravelMode } from "../places/types";
import { mealBudget, type Budget } from "../suggest/replacements";
import { loadDayForSuggestions } from "./day";
import { getTimezone } from "./profile";
import { getPrefs } from "./suggestions";

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "snack", "dinner", "extra"];
const DEFAULT_BUDGET: Budget = { kcal: 600, protein_g: 35 };

export interface NearbyMeal {
  id: string;
  name: string;
  slot: MealSlot;
  kcal: number;
  protein_g: number;
}

/** The meal being replaced (given, or the next planned one today) and its budget. */
async function nearbyContext(userId: string, date: string | null, mealId: string | null) {
  return withUser(userId, async (tx) => {
    const prefs = await getPrefs(tx, userId);
    const d = date ?? localToday(await getTimezone(tx, userId));
    const { state, ctx } = await loadDayForSuggestions(tx, userId, d);
    const pending = pendingMeals(state);
    const meal = mealId
      ? state.meals.find((m) => m.id === mealId) ?? null
      : [...pending].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))[0] ?? null;
    if (mealId && !meal) throw new HttpError(404, "Meal not found for this day");
    if (meal && meal.status !== "planned") throw new HttpError(409, "That meal is already logged or replaced", "not_planned");
    const budget = meal ? mealBudget(state, ctx.targets, meal) : DEFAULT_BUDGET;
    const t = meal ? sumNutrients(meal.lines) : null;
    const nm: NearbyMeal | null = meal && t ? { id: meal.id, name: meal.name, slot: meal.slot, kcal: round1(t.kcal), protein_g: round1(t.protein_g) } : null;
    return { date: d, prefs, budget, meal: nm, slot: (meal?.slot ?? "lunch") as MealSlot };
  });
}

export interface NearbyInput {
  location: LatLng | null;
  query: string | null;
  category: string;
  radius_m: number;
  open_now: boolean;
  max_price: number | null;
  vegetarian: boolean;
  min_rating: number | null;
  travel_mode: TravelMode;
  max_kcal: number | null;
  min_protein_g: number | null;
  date: string | null;
  meal_id: string | null;
}

export function nearbyStatus() {
  return { provider: placesMode(), ai_menus: features.ai() };
}

/**
 * Real places near a point, each with up to two typical orders that fit the meal's budget.
 * Coordinates are used for this request only and never stored.
 */
export async function findNearby(userId: string, input: NearbyInput) {
  const cat = category(input.category);
  if (!cat) throw new HttpError(400, "Unknown category");
  let origin: { location: LatLng; label: string };
  if (input.location) {
    if (!validLatLng(input.location)) throw new HttpError(400, "Invalid location");
    origin = { location: input.location, label: "your current location" };
  } else if (input.query) {
    origin = await geocode(input.query);
  } else {
    throw new HttpError(400, "Share your location or type an address, ZIP code or neighbourhood");
  }
  const c = await nearbyContext(userId, input.date, input.meal_id);
  const { places, provider } = await searchPlaces({ center: origin.location, category: cat, radius_m: input.radius_m, open_now: input.open_now, max_price: input.max_price, mode: input.travel_mode });
  const filtered = filterPlaces(places, input).sort((a, b) => a.distance_m - b.distance_m);
  const recIn: RecInput = { budget: c.budget, slot: c.slot, prefs: c.prefs, max_kcal: input.max_kcal, min_protein_g: input.min_protein_g };
  return {
    origin: { label: origin.label },
    provider,
    date: c.date,
    meal: c.meal,
    budget: c.budget,
    results: filtered.map((place) => ({ place, recommendations: typicalRecommendations(place, recIn, 2) })),
    hidden_by_filters: places.length - filtered.length,
  };
}

export interface MenuInput {
  place: Place;
  text: string | null;
  lookup: boolean;
  date: string | null;
  meal_id: string | null;
  max_kcal: number | null;
  min_protein_g: number | null;
}

/** Recommendations from a real menu: pasted by the user, or looked up online (AI, sourced). */
export async function menuForPlace(userId: string, input: MenuInput) {
  const c = await nearbyContext(userId, input.date, input.meal_id);
  const recIn: RecInput = { budget: c.budget, slot: c.slot, prefs: c.prefs, max_kcal: input.max_kcal, min_protein_g: input.min_protein_g };
  let items: MenuItem[] = [];
  let method: "ai_lookup" | "ai_estimate" | "reference" = "reference";
  let notice: string | null = null;
  if (input.lookup) {
    if (!features.ai()) throw new HttpError(422, "Looking up menus online needs AI, which isn't configured. Paste the menu instead.", "needs_ai");
    if (input.place.demo) throw new HttpError(422, "This is sample data, so there's no real menu to look up. Paste a menu to try it.", "demo");
    try {
      const r = await lookupMenuWithAI(input.place);
      items = r.items;
      method = "ai_lookup";
      if (!items.length) notice = "Couldn't find this menu online with a source we can show you. Open the website or paste the menu.";
      else if (r.dropped) notice = `${r.dropped} item${r.dropped === 1 ? "" : "s"} without a verifiable source ${r.dropped === 1 ? "was" : "were"} left out.`;
    } catch (e) {
      console.error(e);
      throw new HttpError(502, "Couldn't look up the menu right now. Paste it instead, or try again later.");
    }
  } else {
    const parsed = parseMenuText(input.text ?? "");
    if (!parsed.length) throw new HttpError(400, "Paste a few menu items, one per line");
    if (features.ai()) {
      try {
        items = await estimateMenuWithAI(parsed);
        method = "ai_estimate";
      } catch (e) {
        console.error(e);
        notice = "AI estimates aren't available right now, so these use typical reference values.";
      }
    }
    if (method === "reference") {
      items = parsed.map((p) => {
        const est = parseFoodText(p.description ? `${p.name}, ${p.description}` : p.name);
        const ok = est.complete && est.items.length > 0;
        return {
          name: p.name, description: p.description, price_text: p.price_text,
          kcal: ok ? round1(est.totals.kcal) : null, protein_g: ok ? round1(est.totals.protein_g) : null,
          carbs_g: ok ? est.totals.carbs_g : null, fat_g: ok ? est.totals.fat_g : null,
          published: false, confidence: "low" as const, source_url: null,
          assumption: ok ? "typical ingredients and portions" : null,
        };
      });
    }
  }
  const { recs, skipped } = menuRecommendations(input.place, items, recIn, 6);
  return { place_id: input.place.id, method, notice, budget: c.budget, meal: c.meal, recommendations: recs as Recommendation[], skipped, item_count: items.length };
}
