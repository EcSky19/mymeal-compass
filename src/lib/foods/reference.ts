/**
 * Built-in reference foods: approximate values per 100 g, rounded from USDA FoodData
 * Central (SR Legacy / FNDDS) entries for the generic food. Used for quick estimates when
 * no API is configured, for the plan generator and to re-total AI estimates in code.
 *
 * Every value derived from this table is labelled source "usda" with medium confidence,
 * because a generic entry never matches a specific product or recipe exactly.
 */
import type { GroceryCategory, Nutrients } from "../nutrition/types";
import { convert, normalizeUnit, unitDimension } from "../nutrition/units";

export interface ReferenceFood {
  id: string;
  name: string;
  aliases: string[];
  per100g: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  /** Grams per count or volume unit, e.g. { large: 50, cup: 245 }. "default" is used for bare counts ("2 eggs"). */
  units: Record<string, number>;
  category: GroceryCategory;
  tags?: ("vegetarian" | "vegan" | "protein" | "carb" | "fat" | "veg" | "fruit" | "drink" | "treat")[];
}

const f = (
  id: string, name: string, aliases: string[], [kcal, protein_g, carbs_g, fat_g]: [number, number, number, number],
  units: Record<string, number>, category: GroceryCategory, tags: ReferenceFood["tags"] = [],
): ReferenceFood => ({ id, name, aliases, per100g: { kcal, protein_g, carbs_g, fat_g }, units, category, tags });

export const REFERENCE_FOODS: ReferenceFood[] = [
  // Eggs and dairy
  f("egg", "Egg", ["eggs", "boiled egg", "hard-boiled egg", "fried egg", "scrambled egg", "poached egg", "egg over easy"], [155, 12.6, 1.1, 10.6], { default: 50, large: 50, medium: 44, small: 38, piece: 50 }, "dairy", ["vegetarian", "protein"]),
  f("egg-white", "Egg white", ["egg whites"], [52, 10.9, 0.7, 0.2], { default: 33, large: 33, piece: 33, cup: 243 }, "dairy", ["vegetarian", "protein"]),
  f("greek-yogurt-nonfat", "Greek yogurt, plain nonfat", ["greek yogurt", "greek yoghurt", "nonfat greek yogurt", "0% greek yogurt", "skyr"], [59, 10.2, 3.6, 0.4], { default: 170, cup: 245, container: 170, serving: 170 }, "dairy", ["vegetarian", "protein"]),
  f("greek-yogurt-2", "Greek yogurt, plain 2%", ["2% greek yogurt", "low-fat greek yogurt"], [73, 9.9, 3.9, 1.9], { default: 170, cup: 245, container: 170 }, "dairy", ["vegetarian", "protein"]),
  f("yogurt-whole", "Yogurt, plain whole milk", ["yogurt", "yoghurt", "plain yogurt", "full-fat yogurt"], [61, 3.5, 4.7, 3.3], { default: 170, cup: 245 }, "dairy", ["vegetarian"]),
  f("milk-2", "Milk, 2%", ["milk", "2% milk", "reduced fat milk"], [50, 3.3, 4.8, 2.0], { cup: 244, glass: 244, default: 244 }, "dairy", ["vegetarian", "drink"]),
  f("feta", "Feta cheese", ["feta"], [264, 14.2, 4.1, 21.3], { cup: 150, slice: 28, default: 28 }, "dairy", ["vegetarian"]),
  f("cheddar", "Cheddar cheese", ["cheddar", "cheese", "cheese slice", "american cheese"], [403, 24.9, 1.3, 33.1], { slice: 28, cup: 113, default: 28 }, "dairy", ["vegetarian"]),
  f("mozzarella", "Mozzarella, part-skim", ["mozzarella", "string cheese"], [254, 24.3, 2.8, 15.9], { slice: 28, piece: 28, default: 28, cup: 113 }, "dairy", ["vegetarian", "protein"]),
  f("parmesan", "Parmesan", ["parmesan", "parmigiano"], [392, 35.8, 3.2, 25.8], { tbsp: 5, default: 5 }, "dairy", ["vegetarian"]),
  f("cottage-cheese", "Cottage cheese, 2%", ["cottage cheese"], [84, 11, 4.3, 2.3], { cup: 226, default: 113 }, "dairy", ["vegetarian", "protein"]),
  f("cream-cheese", "Cream cheese", ["cream cheese"], [342, 6, 4.1, 34], { tbsp: 14.5, default: 28 }, "dairy", ["vegetarian", "fat"]),
  f("butter", "Butter", ["butter"], [717, 0.9, 0.1, 81.1], { tbsp: 14.2, tsp: 4.7, pat: 5, default: 5 }, "dairy", ["vegetarian", "fat"]),
  f("whey", "Whey protein powder", ["protein powder", "whey protein", "protein shake"], [400, 78, 8, 6], { scoop: 30, default: 30 }, "other", ["vegetarian", "protein"]),

  // Meat, poultry, fish
  f("chicken-breast", "Chicken breast, cooked", ["chicken breast", "grilled chicken", "chicken", "roasted chicken breast", "chicken souvlaki"], [165, 31, 0, 3.6], { default: 120, piece: 172, breast: 172, cup: 140 }, "meat_poultry", ["protein"]),
  f("chicken-thigh", "Chicken thigh, cooked, skinless", ["chicken thigh", "chicken thighs"], [209, 26, 0, 10.9], { default: 100, piece: 100 }, "meat_poultry", ["protein"]),
  f("rotisserie-chicken", "Rotisserie chicken meat", ["rotisserie chicken"], [190, 28, 0, 8], { default: 140, cup: 140 }, "meat_poultry", ["protein"]),
  f("ground-beef-90", "Ground beef 90% lean, cooked", ["ground beef", "lean ground beef", "beef patty", "kofte", "köfte"], [217, 26.1, 0, 11.8], { default: 113, patty: 85, piece: 85 }, "meat_poultry", ["protein"]),
  f("steak", "Lean steak (sirloin), cooked", ["steak", "sirloin", "lean steak", "beef steak"], [190, 30, 0, 7], { default: 170, piece: 170 }, "meat_poultry", ["protein"]),
  f("turkey-deli", "Turkey breast, deli sliced", ["deli turkey", "turkey slices", "sliced turkey"], [104, 17, 4, 2], { slice: 28, default: 56 }, "meat_poultry", ["protein"]),
  f("bacon", "Bacon, cooked", ["bacon"], [541, 37, 1.4, 42], { slice: 8, strip: 8, default: 8 }, "meat_poultry", ["fat"]),
  f("salmon", "Salmon, cooked", ["salmon", "grilled salmon", "baked salmon", "salmon fillet"], [206, 22.1, 0, 12.4], { default: 150, fillet: 150, piece: 150 }, "seafood", ["protein"]),
  f("cod", "Cod, cooked", ["cod", "white fish", "baked cod"], [105, 22.8, 0, 0.9], { default: 150, fillet: 180, piece: 150 }, "seafood", ["protein"]),
  f("sea-bass", "Sea bass, cooked", ["sea bass", "branzino", "seabass", "levrek"], [124, 23.6, 0, 2.6], { default: 150, fillet: 150, piece: 150 }, "seafood", ["protein"]),
  f("tuna-water", "Tuna, canned in water", ["tuna", "canned tuna", "tuna in water"], [116, 25.5, 0, 0.8], { can: 142, default: 142 }, "seafood", ["protein"]),
  f("tuna-oil", "Tuna, canned in oil, drained", ["tuna in olive oil", "tuna in oil"], [198, 29.1, 0, 8.2], { can: 142, default: 142 }, "seafood", ["protein"]),
  f("shrimp", "Shrimp, cooked", ["shrimp", "prawns", "prawn"], [99, 24, 0.2, 0.3], { default: 85, piece: 6, cup: 145 }, "seafood", ["protein"]),

  // Plant protein
  f("tofu", "Tofu, firm", ["tofu"], [144, 17.3, 2.8, 8.7], { default: 126, cup: 252, block: 396 }, "other", ["vegetarian", "vegan", "protein"]),
  f("chickpeas", "Chickpeas, cooked", ["chickpeas", "garbanzo beans"], [164, 8.9, 27.4, 2.6], { cup: 164, can: 240, default: 82 }, "other", ["vegetarian", "vegan", "carb"]),
  f("lentils", "Lentils, cooked", ["lentils", "lentil soup"], [116, 9, 20.1, 0.4], { cup: 198, bowl: 250, default: 99 }, "other", ["vegetarian", "vegan", "carb"]),
  f("black-beans", "Black beans, cooked", ["black beans", "beans"], [132, 8.9, 23.7, 0.5], { cup: 172, default: 86 }, "other", ["vegetarian", "vegan", "carb"]),
  f("hummus", "Hummus", ["hummus", "houmous"], [166, 7.9, 14.3, 9.6], { tbsp: 15, cup: 246, default: 30 }, "other", ["vegetarian", "vegan"]),
  f("falafel", "Falafel", ["falafel"], [333, 13.3, 31.8, 17.8], { piece: 17, default: 17 }, "other", ["vegetarian", "vegan"]),

  // Grains and starches
  f("rice-white", "White rice, cooked", ["rice", "white rice", "steamed rice", "rice pilaf"], [130, 2.7, 28.2, 0.3], { cup: 158, bowl: 200, default: 158 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("rice-brown", "Brown rice, cooked", ["brown rice"], [123, 2.7, 25.6, 1.0], { cup: 195, default: 195 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("bulgur", "Bulgur, cooked", ["bulgur", "bulgur pilaf", "bulghur"], [83, 3.1, 18.6, 0.2], { cup: 182, default: 182 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("quinoa", "Quinoa, cooked", ["quinoa"], [120, 4.4, 21.3, 1.9], { cup: 185, default: 185 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("pasta", "Pasta, cooked", ["pasta", "spaghetti", "penne", "noodles", "macaroni", "orzo"], [158, 5.8, 30.9, 0.9], { cup: 140, plate: 280, bowl: 280, default: 140 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("oats", "Rolled oats, dry", ["oats", "rolled oats"], [379, 13.2, 67.7, 6.5], { cup: 81, default: 40 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("oatmeal", "Oatmeal, cooked with water", ["oatmeal", "porridge"], [71, 2.5, 12, 1.5], { cup: 234, bowl: 234, default: 234 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("bread-wholewheat", "Whole-wheat bread", ["whole wheat bread", "wholegrain bread", "whole grain bread", "wholemeal bread", "whole wheat toast", "toast", "bread"], [247, 13, 41, 3.4], { slice: 32, default: 32 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("bread-white", "White bread", ["white bread", "white toast"], [266, 7.6, 50.6, 3.3], { slice: 27, default: 27 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("pita-ww", "Whole-wheat pita", ["whole wheat pita", "wholegrain pita", "pita", "pita bread", "pitta"], [266, 9.8, 55, 2.6], { piece: 64, default: 64, small: 28, large: 64 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("tortilla", "Flour tortilla", ["tortilla", "wrap", "flour tortilla"], [304, 8.2, 50, 7.5], { piece: 45, default: 45, large: 70, small: 30 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("bagel", "Bagel, plain", ["bagel"], [257, 10, 50.5, 1.6], { piece: 105, default: 105, small: 70 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("croissant", "Croissant, butter", ["croissant"], [406, 8.2, 45.8, 21], { piece: 57, default: 57 }, "grains_bread", ["vegetarian", "treat"]),
  f("cereal", "Breakfast cereal (corn flakes)", ["cereal", "corn flakes"], [357, 7.5, 84, 0.4], { cup: 28, bowl: 40, default: 28 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("granola", "Granola", ["granola"], [471, 10, 64, 20], { cup: 122, default: 30 }, "grains_bread", ["vegetarian", "carb"]),
  f("potato", "Potato, baked", ["potato", "potatoes", "baked potato", "boiled potatoes", "roasted potatoes no added oil", "roasted potatoes no oil"], [93, 2.5, 21.2, 0.1], { default: 173, medium: 173, small: 138, large: 299, cup: 122 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("roasted-potatoes", "Roasted potatoes (with oil)", ["roasted potatoes", "roast potatoes", "roasted potato", "oven roasted potatoes", "potatoes roasted", "rosemary potatoes"], [149, 2.5, 22, 5.8], { default: 150, serving: 150, cup: 120, small: 100, medium: 150, large: 225 }, "grains_bread", ["vegetarian", "vegan", "carb"]),
  f("sweet-potato", "Sweet potato, baked", ["sweet potato", "sweet potatoes", "yam"], [90, 2.0, 20.7, 0.2], { default: 150, medium: 150, small: 100, large: 180, cup: 200 }, "vegetables", ["vegetarian", "vegan", "carb"]),

  // Fruit
  f("banana", "Banana", ["banana", "bananas"], [89, 1.1, 22.8, 0.3], { default: 118, medium: 118, small: 101, large: 136 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("apple", "Apple", ["apple", "apples"], [52, 0.3, 13.8, 0.2], { default: 182, medium: 182, small: 149, large: 223 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("orange", "Orange", ["orange", "oranges"], [47, 0.9, 11.8, 0.1], { default: 131, medium: 131, small: 96, large: 184 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("blueberries", "Blueberries", ["blueberries", "berries", "mixed berries"], [57, 0.7, 14.5, 0.3], { cup: 148, default: 74 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("strawberries", "Strawberries", ["strawberries"], [32, 0.7, 7.7, 0.3], { cup: 152, default: 152, piece: 12 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("grapes", "Grapes", ["grapes"], [69, 0.7, 18.1, 0.2], { cup: 151, default: 151 }, "fruits", ["vegetarian", "vegan", "fruit"]),
  f("avocado", "Avocado", ["avocado", "avocados", "guacamole"], [160, 2, 8.5, 14.7], { default: 136, piece: 136, half: 68, cup: 150 }, "fruits", ["vegetarian", "vegan", "fat"]),

  // Vegetables
  f("tomato", "Tomato", ["tomato", "tomatoes", "cherry tomatoes"], [18, 0.9, 3.9, 0.2], { default: 123, medium: 123, cup: 180 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("cucumber", "Cucumber", ["cucumber", "cucumbers"], [15, 0.7, 3.6, 0.1], { cup: 104, default: 100, piece: 300 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("spinach", "Spinach, raw", ["spinach", "baby spinach"], [23, 2.9, 3.6, 0.4], { cup: 30, default: 30 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("greens", "Mixed salad greens", ["salad", "side salad", "green salad", "lettuce", "mixed greens", "romaine", "arugula"], [15, 1.4, 2.9, 0.2], { cup: 40, bowl: 120, default: 80 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("broccoli", "Broccoli, cooked", ["broccoli"], [35, 2.4, 7.2, 0.4], { cup: 156, default: 156 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("bell-pepper", "Bell pepper", ["bell pepper", "pepper", "peppers", "red pepper"], [31, 1, 6, 0.3], { default: 119, medium: 119, cup: 149 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("onion", "Onion", ["onion", "onions"], [40, 1.1, 9.3, 0.1], { default: 110, medium: 110, cup: 160 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("carrot", "Carrot", ["carrot", "carrots"], [41, 0.9, 9.6, 0.2], { default: 61, medium: 61, cup: 128 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("zucchini", "Zucchini", ["zucchini", "courgette"], [17, 1.2, 3.1, 0.3], { default: 196, medium: 196, cup: 124 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("green-beans", "Green beans, cooked", ["green beans"], [35, 1.9, 7.9, 0.3], { cup: 125, default: 125 }, "vegetables", ["vegetarian", "vegan", "veg"]),
  f("roasted-veg", "Roasted vegetables (no oil)", ["roasted vegetables", "grilled vegetables", "vegetables", "veggies", "mixed vegetables"], [40, 1.5, 8, 0.4], { cup: 150, default: 150 }, "vegetables", ["vegetarian", "vegan", "veg"]),

  // Nuts, fats, extras
  f("olives", "Olives", ["olives", "olive", "kalamata olives", "green olives", "black olives"], [145, 1, 3.8, 15.3], { piece: 4, default: 4, tbsp: 9 }, "vegetables", ["vegetarian", "vegan", "fat"]),
  f("almonds", "Almonds", ["almonds", "almond"], [579, 21.2, 21.6, 49.9], { piece: 1.2, cup: 143, handful: 28, default: 28 }, "nuts", ["vegetarian", "vegan", "fat"]),
  f("walnuts", "Walnuts", ["walnuts", "walnut"], [654, 15.2, 13.7, 65.2], { piece: 2, half: 2, cup: 117, handful: 28, default: 28 }, "nuts", ["vegetarian", "vegan", "fat"]),
  f("peanut-butter", "Peanut butter", ["peanut butter"], [588, 25, 20, 50], { tbsp: 16, tsp: 5.3, default: 16 }, "nuts", ["vegetarian", "vegan", "fat"]),
  f("olive-oil", "Olive oil", ["olive oil", "oil", "extra virgin olive oil"], [884, 0, 0, 100], { tbsp: 13.5, tsp: 4.5, default: 4.5 }, "oils_seasonings", ["vegetarian", "vegan", "fat"]),
  f("honey", "Honey", ["honey"], [304, 0.3, 82.4, 0], { tbsp: 21, tsp: 7, default: 7 }, "oils_seasonings", ["vegetarian", "treat"]),
  f("mayonnaise", "Mayonnaise", ["mayonnaise", "mayo"], [680, 1, 0.6, 75], { tbsp: 13.8, default: 13.8 }, "oils_seasonings", ["vegetarian", "fat"]),
  f("ketchup", "Ketchup", ["ketchup"], [101, 1, 27, 0.1], { tbsp: 17, default: 17 }, "oils_seasonings", ["vegetarian", "vegan"]),
  f("sugar", "Sugar", ["sugar"], [387, 0, 100, 0], { tsp: 4.2, tbsp: 12.5, default: 4.2 }, "oils_seasonings", ["vegetarian", "vegan", "treat"]),
  f("dark-chocolate", "Dark chocolate (70–85%)", ["dark chocolate", "chocolate"], [598, 7.8, 45.9, 42.6], { square: 10, piece: 10, bar: 100, default: 20 }, "other", ["vegetarian", "treat"]),

  // Common takeout and snacks (typical values; brands vary)
  f("pizza-cheese", "Cheese pizza, regular crust", ["cheese pizza", "pizza", "margherita pizza", "slice of pizza"], [266, 11.4, 33.3, 9.7], { slice: 107, default: 107 }, "other", ["vegetarian", "treat"]),
  f("pizza-pepperoni", "Pepperoni pizza, regular crust", ["pepperoni pizza"], [290, 12, 32, 12.5], { slice: 111, default: 111 }, "other", ["treat"]),
  f("cheeseburger", "Cheeseburger with bun", ["cheeseburger", "burger", "hamburger"], [263, 13, 26, 12], { default: 120, piece: 120, small: 115, large: 220 }, "other", ["treat"]),
  f("fries", "French fries", ["fries", "french fries", "chips"], [312, 3.4, 41.4, 14.7], { small: 71, medium: 117, large: 154, default: 117, cup: 50 }, "other", ["vegetarian", "vegan", "treat"]),
  f("potato-chips", "Potato chips", ["potato chips", "crisps"], [536, 7, 53, 34.6], { bag: 28, default: 28, cup: 20 }, "other", ["vegetarian", "vegan", "treat"]),
  f("ice-cream", "Vanilla ice cream", ["ice cream"], [207, 3.5, 23.6, 11], { scoop: 66, cup: 132, default: 66 }, "dairy", ["vegetarian", "treat"]),
  f("cookie", "Chocolate chip cookie", ["cookie", "cookies"], [480, 5, 65, 23], { piece: 16, default: 16, large: 40 }, "other", ["vegetarian", "treat"]),
  f("popcorn", "Popcorn, air-popped", ["popcorn"], [387, 12.9, 77.8, 4.5], { cup: 8, default: 24 }, "other", ["vegetarian", "vegan"]),

  // Drinks (per 100 ml ≈ 100 g)
  f("cola", "Cola", ["coke", "cola", "soda", "pepsi", "soft drink"], [39, 0, 10.6, 0], { can: 355, bottle: 591, small: 473, medium: 621, large: 887, cup: 237, glass: 250, default: 355 }, "other", ["drink", "treat"]),
  f("diet-cola", "Diet cola", ["diet coke", "diet soda", "coke zero", "zero sugar soda", "diet pepsi"], [0, 0, 0, 0], { can: 355, bottle: 591, default: 355 }, "other", ["drink"]),
  f("orange-juice", "Orange juice", ["orange juice", "juice", "oj"], [45, 0.7, 10.4, 0.2], { cup: 248, glass: 248, default: 248 }, "fruits", ["drink"]),
  f("latte", "Latte, 2% milk", ["latte", "cappuccino", "flat white"], [40, 2.6, 3.9, 1.5], { small: 355, tall: 355, medium: 473, grande: 473, large: 591, venti: 591, cup: 237, default: 355 }, "other", ["drink"]),
  f("coffee", "Coffee, black", ["coffee", "black coffee", "espresso", "americano"], [1, 0.1, 0, 0], { cup: 237, default: 237 }, "other", ["drink"]),
  f("tea", "Tea, unsweetened", ["tea", "green tea", "black tea"], [1, 0, 0.3, 0], { cup: 237, default: 237 }, "other", ["drink"]),
  f("beer", "Beer, regular", ["beer", "lager"], [43, 0.5, 3.6, 0], { can: 355, bottle: 355, pint: 473, default: 355 }, "other", ["drink", "treat"]),
  f("wine", "Wine", ["wine", "red wine", "white wine", "glass of wine"], [83, 0.1, 2.7, 0], { glass: 150, default: 150 }, "other", ["drink", "treat"]),
];

const BY_ID = new Map(REFERENCE_FOODS.map((x) => [x.id, x]));
export function referenceFood(id: string): ReferenceFood {
  const r = BY_ID.get(id);
  if (!r) throw new Error(`Unknown reference food ${id}`);
  return r;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9çğıöşü%' -]+/g, " ").replace(/\s+/g, " ").trim();
}

const INDEX = REFERENCE_FOODS.flatMap((food) => [food.name, ...food.aliases].map((a) => ({ alias: norm(a), food }))).sort(
  (a, b) => b.alias.length - a.alias.length,
);

/** Best reference match for a free-text food name (longest alias contained in the text). */
export function matchReference(text: string): { food: ReferenceFood; alias: string } | null {
  const t = ` ${norm(text)} `;
  for (const { alias, food } of INDEX) {
    const a = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\s${a}(?:s|es)?\\s`).test(t)) return { food, alias };
  }
  return null;
}

export function searchReference(q: string, limit = 8): ReferenceFood[] {
  const t = norm(q);
  if (!t) return [];
  const scored = REFERENCE_FOODS.map((food) => {
    const names = [food.name, ...food.aliases].map(norm);
    const scores = names.map((n) => (n === t ? 3 : n.startsWith(t) ? 2 : n.includes(t) || t.includes(n) ? 1 : 0));
    const best = Math.max(...scores);
    // Ties go to the closest (shortest) matching name: "roasted pot" → "roasted potatoes" before "roasted potatoes no added oil".
    const len = Math.min(...names.filter((_, i) => scores[i] === best).map((n) => n.length));
    return { food, best, len };
  }).filter((x) => x.best > 0);
  return scored.sort((a, b) => b.best - a.best || a.len - b.len).slice(0, limit).map((x) => x.food);
}

/** Grams for `quantity unit` of a food, or null if the unit can't be resolved. */
export function gramsFor(food: Pick<ReferenceFood, "units">, quantity: number, unit: string): number | null {
  const u = normalizeUnit(unit || "default");
  const dim = unitDimension(u);
  if (dim === "mass") return convert(quantity, u, "g");
  if (food.units[u] != null) return quantity * food.units[u];
  if (dim === "volume") {
    const cup = food.units.cup;
    // Without a cup weight, assume water-like density.
    const gPerMl = cup ? cup / 236.5882365 : 1;
    return convert(quantity, u, "ml") * gPerMl;
  }
  if (["serving", "portion", "piece", "default", "each", "whole", "unit"].includes(u) && food.units.default != null) return quantity * food.units.default;
  return null;
}

export function nutrientsForGrams(food: Pick<ReferenceFood, "per100g">, grams: number): Nutrients {
  const r = grams / 100;
  const p = food.per100g;
  return {
    kcal: Math.round(p.kcal * r * 10) / 10,
    protein_g: Math.round(p.protein_g * r * 10) / 10,
    carbs_g: Math.round(p.carbs_g * r * 10) / 10,
    fat_g: Math.round(p.fat_g * r * 10) / 10,
  };
}
