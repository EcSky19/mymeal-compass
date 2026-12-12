/**
 * Allergen and exclusion checks. Allergens are hard blocks: anything suggested by the app
 * (replacements, generated plans, assistant ideas) that matches one is dropped. Meals the
 * user imported themselves are flagged, never silently changed.
 *
 * Matching is keyword based and deliberately cautious: a false alarm is better than a miss.
 */

export const ALLERGENS = {
  peanuts: { label: "Peanuts", terms: ["peanut", "groundnut", "satay", "goober"] },
  tree_nuts: {
    label: "Tree nuts",
    terms: ["almond", "walnut", "cashew", "pistachio", "hazelnut", "pecan", "macadamia", "brazil nut", "pine nut", "chestnut", "praline", "marzipan", "nutella", "baklava", "pesto", "mixed nuts", "nuts", "nut butter", "frangipane"],
  },
  dairy: {
    label: "Milk / dairy",
    terms: ["milk", "cheese", "feta", "yogurt", "yoghurt", "butter", "cream", "labneh", "halloumi", "mozzarella", "parmesan", "ricotta", "kefir", "ghee", "whey", "casein", "tzatziki", "ayran", "ice cream", "latte", "cappuccino", "kaymak", "paneer", "mascarpone", "burrata", "skyr", "quark", "custard", "lactose"],
    except: ["peanut butter", "almond butter", "nut butter", "cashew butter", "cocoa butter", "shea butter", "coconut milk", "coconut cream", "almond milk", "oat milk", "soy milk", "rice milk", "butter beans", "butternut", "cream of tartar", "dairy-free", "vegan cheese"],
  },
  eggs: { label: "Eggs", terms: ["egg", "omelette", "omelet", "frittata", "mayonnaise", "mayo", "meringue", "aioli", "menemen", "shakshuka", "quiche", "hollandaise", "carbonara"], except: ["eggplant", "egg-free"] },
  fish: {
    label: "Fish",
    terms: ["fish", "salmon", "cod", "tuna", "sea bass", "seabass", "bass", "anchov", "sardine", "trout", "halibut", "mackerel", "tilapia", "branzino", "haddock", "snapper", "swordfish", "herring", "sole", "pollock", "caesar dressing", "worcestershire", "lox", "levrek", "çupra", "dorade"],
    except: ["shellfish"],
  },
  shellfish: {
    label: "Shellfish",
    terms: ["shrimp", "prawn", "crab", "lobster", "crayfish", "langoustine", "scallop", "clam", "mussel", "oyster", "squid", "calamari", "octopus", "shellfish", "seafood"],
  },
  wheat: {
    label: "Wheat",
    terms: ["wheat", "flour", "bread", "pita", "pitta", "pasta", "couscous", "bulgur", "bulghur", "semolina", "farro", "spelt", "seitan", "breadcrumb", "panko", "cracker", "tortilla", "noodle", "orzo", "phyllo", "filo", "simit", "bagel", "toast", "croissant", "pizza", "lavash", "börek", "borek", "gözleme", "spaghetti", "penne", "lasagna", "baguette", "wrap", "bun", "muffin", "pancake", "waffle", "cereal", "granola", "biscuit", "cookie", "cake", "pastry", "dumpling", "sandwich"],
    except: ["buckwheat", "gluten-free", "corn tortilla", "rice noodle"],
  },
  gluten: {
    label: "Gluten",
    terms: ["gluten", "barley", "rye", "malt", "beer", "freekeh"],
    // gluten also includes everything wheat matches (see expand below)
    except: ["gluten-free"],
  },
  soy: { label: "Soy", terms: ["soy", "soya", "tofu", "edamame", "tempeh", "miso", "tamari", "shoyu"] },
  sesame: { label: "Sesame", terms: ["sesame", "tahini", "tahin", "hummus", "houmous", "halva", "helva", "simit", "za'atar", "zaatar", "baba ganoush"] },
} as const satisfies Record<string, { label: string; terms: readonly string[]; except?: readonly string[] }>;

export type AllergenId = keyof typeof ALLERGENS;
export const ALLERGEN_IDS = Object.keys(ALLERGENS) as AllergenId[];

export function isAllergenId(x: string): x is AllergenId {
  return x in ALLERGENS;
}

function normalize(s: string): string {
  return ` ${s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'çğıöşüéè-]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

/** Plural-tolerant phrase match on word boundaries ("eggs" matches "egg", "anchov" matches "anchovies"). */
function hasTerm(text: string, term: string): boolean {
  const t = normalize(term).trim();
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const open = t.endsWith("anchov") ? "[a-z]*" : "(?:s|es|ies)?";
  return new RegExp(`(^|[\\s-])${esc}${open}(?=$|[\\s-])`).test(text);
}

function stripExceptions(text: string, except: readonly string[] = []): string {
  let out = text;
  for (const e of except) {
    const n = normalize(e).trim();
    out = out.split(n).join(" ");
  }
  return out;
}

export interface AllergenHit {
  allergen: AllergenId;
  label: string;
  term: string;
}

/** Which of `allergens` appear in `text`. */
export function findAllergens(text: string, allergens: readonly string[]): AllergenHit[] {
  const base = normalize(text);
  const hits: AllergenHit[] = [];
  for (const id of allergens) {
    if (!isAllergenId(id)) continue;
    const a: { label: string; terms: readonly string[]; except?: readonly string[] } = ALLERGENS[id];
    const terms: readonly string[] = id === "gluten" ? [...a.terms, ...ALLERGENS.wheat.terms] : a.terms;
    const except: readonly string[] = id === "gluten" ? [...(a.except ?? []), ...ALLERGENS.wheat.except] : (a.except ?? []);
    const t = stripExceptions(base, except);
    const term = terms.find((x) => hasTerm(t, x));
    if (term) hits.push({ allergen: id, label: a.label, term });
  }
  return hits;
}

/** Excluded ingredients ("Never suggest"), matched as whole words, plural tolerant. */
export function findExclusions(text: string, exclusions: readonly string[]): string[] {
  const base = normalize(text);
  return exclusions.filter((e) => e.trim() && hasTerm(base, e.replace(/s$/i, "")));
}

export interface MealLike {
  name: string;
  instructions?: string | null;
  lines: { name: string }[];
}

export interface MealCheck {
  allergens: AllergenHit[];
  exclusions: string[];
  ok: boolean;
}

export function checkMeal(meal: MealLike, prefs: { allergens?: readonly string[]; excluded_ingredients?: readonly string[] }): MealCheck {
  const text = [meal.name, ...meal.lines.map((l) => l.name)].join(" · ");
  const allergens = findAllergens(text, prefs.allergens ?? []);
  const exclusions = findExclusions(text, prefs.excluded_ingredients ?? []);
  return { allergens, exclusions, ok: allergens.length === 0 && exclusions.length === 0 };
}

/** Text for AI prompts. Never includes anything but the lists themselves. */
export function allergenPrompt(prefs: { allergens?: readonly string[]; excluded_ingredients?: readonly string[] }): string {
  const a = (prefs.allergens ?? []).filter(isAllergenId).map((id) => `${ALLERGENS[id].label} (e.g. ${ALLERGENS[id].terms.slice(0, 6).join(", ")})`);
  const e = prefs.excluded_ingredients ?? [];
  return [
    a.length ? `ALLERGIES (never include, not even as a garnish, sauce or trace): ${a.join("; ")}.` : "No allergies recorded.",
    e.length ? `Never suggest: ${e.join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}
