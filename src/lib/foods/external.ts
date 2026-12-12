import "server-only";
import { env } from "../env";
import { HttpError } from "../api";
import type { Confidence, GroceryCategory, NutritionSource } from "../nutrition/types";
import { categorizeIngredient } from "../nutrition/categorize";
import { searchReference, type ReferenceFood } from "./reference";

/** A food from any source, normalised to per-100 g values. */
export interface FoodResult {
  id: string; // "ref:egg", "usda:171287", "off:3017620422003"
  name: string;
  brand: string | null;
  source: NutritionSource;
  confidence: Confidence;
  per100g: { kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null };
  units: Record<string, number>;
  category: GroceryCategory;
  serving: { quantity: number; unit: string; grams: number } | null;
}

const TIMEOUT_MS = 4000;
// Generic client name only: no user or account details go to third parties.
const UA = "MyMealCompass/1.0 (meal planning app)";

async function getJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function fromReference(r: ReferenceFood): FoodResult {
  const serving = r.units.default ? { quantity: 1, unit: "serving", grams: r.units.default } : null;
  return { id: `ref:${r.id}`, name: r.name, brand: null, source: "usda", confidence: "medium", per100g: r.per100g, units: r.units, category: r.category, serving };
}

// ---------------------------------------------------------------------------
// USDA FoodData Central
// ---------------------------------------------------------------------------

interface FdcNutrient { nutrientId?: number; nutrientNumber?: string; value?: number; unitName?: string }
interface FdcFood { fdcId: number; description: string; brandOwner?: string; brandName?: string; dataType?: string; foodNutrients?: FdcNutrient[]; servingSize?: number; servingSizeUnit?: string }

const FDC = { kcal: ["1008", "208", "2047", "2048"], protein: ["1003", "203"], carbs: ["1005", "205"], fat: ["1004", "204"] };

function fdcValue(ns: FdcNutrient[] | undefined, keys: string[]): number | null {
  for (const k of keys) {
    const n = ns?.find((x) => String(x.nutrientId) === k || x.nutrientNumber === k);
    if (n && typeof n.value === "number" && (k !== "1008" || n.unitName?.toUpperCase() !== "KJ")) return n.value;
  }
  return null;
}

export function parseFdcFood(food: FdcFood): FoodResult | null {
  const kcal = fdcValue(food.foodNutrients, FDC.kcal);
  if (kcal == null) return null;
  const branded = food.dataType === "Branded";
  const name = titleCase(food.description);
  const grams = food.servingSize && /^(g|grm)$/i.test(food.servingSizeUnit ?? "") ? food.servingSize : null;
  return {
    id: `usda:${food.fdcId}`,
    name,
    brand: branded ? (food.brandName || food.brandOwner || null) : null,
    source: "usda",
    confidence: branded ? "medium" : "high",
    per100g: { kcal, protein_g: fdcValue(food.foodNutrients, FDC.protein) ?? 0, carbs_g: fdcValue(food.foodNutrients, FDC.carbs), fat_g: fdcValue(food.foodNutrients, FDC.fat) },
    units: grams ? { serving: grams, default: grams } : {},
    category: categorizeIngredient(name),
    serving: grams ? { quantity: 1, unit: "serving", grams } : null,
  };
}

export async function searchUsda(q: string, limit = 6): Promise<FoodResult[]> {
  if (!env.usdaApiKey) return [];
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(env.usdaApiKey)}&query=${encodeURIComponent(q)}&pageSize=${limit}&dataType=${encodeURIComponent("Foundation,SR Legacy,Survey (FNDDS),Branded")}`;
  const data = (await getJson(url)) as { foods?: FdcFood[] } | null;
  return (data?.foods ?? []).map(parseFdcFood).filter((x): x is FoodResult => x !== null);
}

// ---------------------------------------------------------------------------
// Open Food Facts (packaged foods, barcodes). No key needed.
// ---------------------------------------------------------------------------

interface OffProduct { code?: string; product_name?: string; brands?: string; serving_quantity?: number | string; serving_size?: string; nutriments?: Record<string, number | string> }

export function parseOffProduct(p: OffProduct): FoodResult | null {
  const n = p.nutriments ?? {};
  const num = (k: string) => (n[k] === undefined || n[k] === "" ? null : Number(n[k]));
  let kcal = num("energy-kcal_100g");
  if (kcal == null && num("energy_100g") != null) kcal = Math.round((num("energy_100g")! / 4.184) * 10) / 10;
  if (kcal == null || !p.product_name) return null;
  const grams = Number(p.serving_quantity) || null;
  const name = p.product_name.trim();
  return {
    id: `off:${p.code ?? name}`,
    name,
    brand: p.brands?.split(",")[0]?.trim() || null,
    source: "open_food_facts",
    confidence: "medium",
    per100g: { kcal, protein_g: num("proteins_100g") ?? 0, carbs_g: num("carbohydrates_100g"), fat_g: num("fat_100g") },
    units: grams ? { serving: grams, default: grams } : {},
    category: categorizeIngredient(name),
    serving: grams ? { quantity: 1, unit: "serving", grams } : null,
  };
}

const OFF_FIELDS = "code,product_name,brands,serving_quantity,serving_size,nutriments";

/** null = not in Open Food Facts; throws 503 when the service can't be reached. */
export async function lookupBarcode(code: string): Promise<FoodResult | null> {
  if (!/^\d{6,14}$/.test(code)) return null;
  let res: Response;
  try {
    res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new HttpError(503, "Open Food Facts couldn't be reached just now. Try again in a moment, or enter the values from the label.", "lookup_unavailable");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(503, "Open Food Facts couldn't be reached just now. Try again in a moment, or enter the values from the label.", "lookup_unavailable");
  const data = (await res.json().catch(() => null)) as { status?: number; product?: OffProduct } | null;
  if (!data?.product) return null;
  return parseOffProduct({ ...data.product, code });
}

export async function searchOpenFoodFacts(q: string, limit = 5): Promise<FoodResult[]> {
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${limit}&fields=${OFF_FIELDS}`;
  const data = (await getJson(url)) as { products?: OffProduct[] } | null;
  return (data?.products ?? []).map(parseOffProduct).filter((x): x is FoodResult => x !== null);
}

/** Reference foods first (instant), then USDA and Open Food Facts in parallel. */
export async function searchFoods(q: string): Promise<FoodResult[]> {
  const query = q.trim().slice(0, 100);
  if (query.length < 2) return [];
  const ref = searchReference(query, 5).map(fromReference);
  const [usda, off] = await Promise.all([searchUsda(query), searchOpenFoodFacts(query)]);
  const seen = new Set<string>();
  return [...ref, ...usda, ...off].filter((r) => {
    const k = `${r.name.toLowerCase()}|${r.brand ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 15);
}

function titleCase(s: string) {
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
