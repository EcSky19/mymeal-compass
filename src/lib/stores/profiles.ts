import type { GroceryCategory } from "../nutrition/types";

/**
 * Curated profiles of major US grocery chains. None of these chains (apart from Kroger) offers a
 * public product API, so section layouts, store brands and pack sizes are general knowledge about
 * how each chain usually works, not live inventory. The UI says so.
 */
export type StoreId =
  | "trader_joes" | "whole_foods" | "costco" | "kroger" | "safeway" | "walmart" | "target" | "aldi" | "sprouts" | "publix" | "heb";

export type SectionId = "produce" | "meat" | "seafood" | "dairy" | "bakery" | "pantry" | "nuts_snacks" | "oils_spices" | "frozen" | "other";

export interface StoreProfile {
  id: StoreId;
  name: string;
  /** House brand(s) to look for. */
  brand: string;
  /** Section labels in the order you usually walk the store. */
  sections: { id: SectionId; label: string }[];
  /** Product search on the chain's own site ({q} is replaced). */
  searchUrl: string;
  /** Bulk club: show typical pack sizes and how many to buy. */
  bulk?: boolean;
  /** One or two lines about shopping there. */
  note: string;
}

const STD: { id: SectionId; label: string }[] = [
  { id: "produce", label: "Produce" },
  { id: "bakery", label: "Bakery" },
  { id: "meat", label: "Meat" },
  { id: "seafood", label: "Seafood" },
  { id: "dairy", label: "Dairy and eggs" },
  { id: "pantry", label: "Pantry: grains, pasta, beans" },
  { id: "oils_spices", label: "Oils, condiments and spices" },
  { id: "nuts_snacks", label: "Nuts and snacks" },
  { id: "frozen", label: "Frozen" },
  { id: "other", label: "Other" },
];

export const STORES: Record<StoreId, StoreProfile> = {
  trader_joes: {
    id: "trader_joes", name: "Trader Joe's", brand: "Trader Joe's",
    sections: [
      { id: "produce", label: "Fresh produce and flowers" },
      { id: "bakery", label: "Bread and tortillas" },
      { id: "dairy", label: "Cheese, dairy and eggs" },
      { id: "meat", label: "Fresh meat" },
      { id: "seafood", label: "Fish and seafood" },
      { id: "pantry", label: "Grains, pasta and canned goods" },
      { id: "oils_spices", label: "Oils, sauces and spices" },
      { id: "nuts_snacks", label: "Nuts, dried fruit and snacks" },
      { id: "frozen", label: "Frozen" },
      { id: "other", label: "Other" },
    ],
    searchUrl: "https://www.traderjoes.com/home/search?q={q}&section=products",
    note: "Mostly Trader Joe's own label and a smaller range than a supermarket, so a few items may need a swap. No online ordering or delivery.",
  },
  whole_foods: {
    id: "whole_foods", name: "Whole Foods Market", brand: "365 by Whole Foods Market",
    sections: STD.map((s) => (s.id === "meat" ? { ...s, label: "Meat counter" } : s.id === "seafood" ? { ...s, label: "Seafood counter" } : s)),
    searchUrl: "https://www.amazon.com/s?k={q}&i=wholefoods",
    note: "365 is the house brand. Prime members can order through Amazon for pickup or delivery.",
  },
  costco: {
    id: "costco", name: "Costco", brand: "Kirkland Signature", bulk: true,
    sections: [
      { id: "produce", label: "Produce cooler" },
      { id: "meat", label: "Meat" },
      { id: "seafood", label: "Seafood" },
      { id: "dairy", label: "Dairy and eggs cooler" },
      { id: "bakery", label: "Bakery" },
      { id: "pantry", label: "Pantry and dry goods" },
      { id: "oils_spices", label: "Oils and spices" },
      { id: "nuts_snacks", label: "Nuts and snacks" },
      { id: "frozen", label: "Frozen" },
      { id: "other", label: "Other" },
    ],
    searchUrl: "https://www.costco.com/s?keyword={q}",
    note: "Membership store with bulk packs. Buy what freezes or keeps well in bulk, and get small amounts elsewhere.",
  },
  kroger: { id: "kroger", name: "Kroger (and Ralphs, Fred Meyer, King Soopers)", brand: "Kroger or Simple Truth", sections: STD, searchUrl: "https://www.kroger.com/search?query={q}", note: "Simple Truth is the natural and organic house brand." },
  safeway: { id: "safeway", name: "Safeway (and Albertsons, Vons)", brand: "Signature Select or O Organics", sections: STD, searchUrl: "https://www.safeway.com/shop/search-results.html?q={q}", note: "O Organics is the organic house brand." },
  walmart: { id: "walmart", name: "Walmart", brand: "Great Value", sections: STD, searchUrl: "https://www.walmart.com/search?q={q}", note: "Great Value is usually the cheapest option." },
  target: { id: "target", name: "Target", brand: "Good & Gather", sections: STD, searchUrl: "https://www.target.com/s?searchTerm={q}", note: "Grocery range varies a lot by store size." },
  aldi: { id: "aldi", name: "ALDI", brand: "ALDI house brands (Simply Nature for organic)", sections: STD, searchUrl: "https://www.aldi.us/results?q={q}", note: "Small, mostly own-label range. Bring a bag and a quarter for the cart." },
  sprouts: { id: "sprouts", name: "Sprouts Farmers Market", brand: "Sprouts", sections: STD, searchUrl: "https://shop.sprouts.com/search?search_term={q}", note: "Produce is the centre of the store, and bulk bins suit nuts and grains." },
  publix: { id: "publix", name: "Publix", brand: "Publix or GreenWise", sections: STD, searchUrl: "https://www.publix.com/search?searchTerm={q}", note: "GreenWise is the organic house brand." },
  heb: { id: "heb", name: "H-E-B", brand: "H-E-B or Hill Country Fare", sections: STD, searchUrl: "https://www.heb.com/search/?q={q}", note: "H-E-B Organics is the organic house brand." },
};

export const STORE_IDS = Object.keys(STORES) as StoreId[];

export function isStoreId(v: unknown): v is StoreId {
  return typeof v === "string" && v in STORES;
}

export function storeSearchUrl(store: StoreId, query: string) {
  return STORES[store].searchUrl.replace("{q}", encodeURIComponent(query));
}

const CATEGORY_SECTION: Record<GroceryCategory, SectionId> = {
  meat_poultry: "meat", seafood: "seafood", dairy: "dairy", fruits: "produce", vegetables: "produce",
  grains_bread: "pantry", nuts: "nuts_snacks", oils_seasonings: "oils_spices", other: "other",
};

/** Where an item usually sits, from its grocery category and a few name hints. */
export function sectionFor(name: string, category: GroceryCategory): SectionId {
  const n = name.toLowerCase();
  if (/\bfrozen\b/.test(n)) return "frozen";
  if (/\b(bread|tortillas?|bagels?|pita|naan|buns?|rolls?|wraps?|english muffins?|sourdough)\b/.test(n)) return "bakery";
  if (/\b(potato(es)?|sweet potato(es)?|yams?)\b/.test(n)) return "produce";
  if (/\b(eggs?|egg whites)\b/.test(n)) return "dairy";
  if (/\b(hummus|tofu|tempeh)\b/.test(n)) return "dairy";
  if (/\b(beans|lentils|chickpeas)\b/.test(n) && category === "other") return "pantry";
  if (/\b(peanut butter|almond butter|granola|protein bars?|rice cakes?|dark chocolate|dried)\b/.test(n)) return "nuts_snacks";
  if (/\b(salsa|vinegar|soy sauce|honey|mustard|hot sauce|maple syrup)\b/.test(n)) return "oils_spices";
  if (category === "other" && /\b(protein powder|whey)\b/.test(n)) return "nuts_snacks";
  return CATEGORY_SECTION[category];
}

/**
 * Typical Costco pack sizes. `grams` (or `count`) lets us say how many packs a week needs.
 * Sizes vary by region and season; they are shown as "typical".
 */
const COSTCO_PACKS: { re: RegExp; pack: string; grams?: number; ml?: number; count?: number }[] = [
  { re: /chicken (breast|thigh)/, pack: "about 6 lb tray", grams: 2720 },
  { re: /ground (beef|turkey|chicken)/, pack: "about 4 lb pack", grams: 1810 },
  { re: /\bsalmon\b/, pack: "about 3 lb fillet (or 3 lb frozen bag)", grams: 1360 },
  { re: /\b(shrimp|prawns)\b/, pack: "2 lb frozen bag", grams: 907 },
  { re: /\b(tuna)\b/, pack: "8 cans", count: 8 },
  { re: /\begg whites?\b/, pack: "6 × 16 oz cartons", ml: 2840 },
  { re: /\beggs?\b/, pack: "24 or 60 count", count: 24 },
  { re: /greek yogh?urt/, pack: "48 oz tub", grams: 1360 },
  { re: /cottage cheese/, pack: "48 oz tub", grams: 1360 },
  { re: /\bmilk\b/, pack: "2 × 1 gallon", ml: 7570 },
  { re: /cheese/, pack: "2 lb block or bag", grams: 907 },
  { re: /\b(blueberries|strawberries|raspberries|berries)\b/, pack: "18 oz to 2 lb clamshell", grams: 680 },
  { re: /\bspinach\b|\bkale\b|mixed greens|spring mix/, pack: "1 to 2.5 lb tub", grams: 450 },
  { re: /\bbroccoli\b/, pack: "3 lb bag", grams: 1360 },
  { re: /\bbananas?\b/, pack: "bunch of about 3 lb", grams: 1360 },
  { re: /\bavocados?\b/, pack: "bag of 5 or 6", count: 5 },
  { re: /\bapples?\b/, pack: "5 to 8 lb bag", grams: 2270 },
  { re: /sweet potato/, pack: "6 lb bag", grams: 2720 },
  { re: /\bpotato/, pack: "10 lb bag", grams: 4540 },
  { re: /\b(rice)\b/, pack: "12 to 25 lb bag", grams: 5440 },
  { re: /\bquinoa\b/, pack: "4.5 lb bag", grams: 2040 },
  { re: /\boats|oatmeal\b/, pack: "10 lb bag", grams: 4540 },
  { re: /\b(bread|sourdough)\b/, pack: "2 loaves", count: 2 },
  { re: /\btortillas?\b/, pack: "2 packs of 10 to 20", count: 20 },
  { re: /olive oil/, pack: "2 L bottle", ml: 2000 },
  { re: /\balmonds?\b|\bwalnuts?\b|\bcashews?\b|mixed nuts/, pack: "3 lb bag", grams: 1360 },
  { re: /peanut butter|almond butter/, pack: "2 × 28 oz jars", grams: 1590 },
  { re: /\bonions?\b/, pack: "10 lb bag", grams: 4540 },
  { re: /\bbell peppers?\b|\bpeppers\b/, pack: "6 pack", count: 6 },
  { re: /\btomato(es)?\b/, pack: "2 to 4 lb pack", grams: 1130 },
  { re: /\bhummus\b/, pack: "2 lb tub", grams: 907 },
];

export interface PackSuggestion { pack: string; packs: number | null }

/** Typical bulk pack and how many cover the week (null when the units don't line up). */
export function costcoPack(name: string, need: { quantity: number; unit: string }): PackSuggestion | null {
  const n = name.toLowerCase();
  // Mixed lines ("Cucumber, tomato, onion") and prepared items aren't bought as one bulk pack.
  if (/,| and |\b(dressing|sauce|salad|soup|broth)\b/.test(n)) return null;
  const p = COSTCO_PACKS.find((x) => x.re.test(n));
  if (!p) return null;
  let packs: number | null = null;
  if (p.grams && need.unit === "g") packs = Math.max(1, Math.ceil(need.quantity / p.grams));
  else if (p.ml && need.unit === "ml") packs = Math.max(1, Math.ceil(need.quantity / p.ml));
  else if (p.count && !["g", "ml", "slice", "slices", "portion", "portions", "serving", "servings"].includes(need.unit)) packs = Math.max(1, Math.ceil(need.quantity / p.count));
  return { pack: p.pack, packs };
}
