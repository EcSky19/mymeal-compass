/**
 * A bank of simple meals built only from reference foods, so every calorie and gram of
 * protein is computed by code. Used by the plan generator and as replacement ideas when
 * AI isn't available (or to top AI ideas up to at least three).
 */
import { gramsFor, nutrientsForGrams, referenceFood } from "../foods/reference";
import { roundQuantity } from "../nutrition/adjust";
import type { IngredientLine, MealSlot } from "../nutrition/types";
import { formatQuantity } from "../nutrition/units";

export type Context = "home" | "work" | "traveling" | "restaurant" | "grocery" | "takeout";
export type Diet = "any" | "pescatarian" | "vegetarian" | "vegan";
export type Cuisine = "mediterranean" | "american" | "mexican" | "asian" | "italian" | "any";

interface Part {
  ref: string;
  qty: number;
  unit: string;
  /** Round to whole units when scaling (eggs, slices, pieces). */
  whole?: boolean;
  /** Scales with the meal (false = garnish or fixed item). */
  scale?: boolean;
}

export interface BankMeal {
  id: string;
  name: string;
  slots: MealSlot[];
  cuisine: Cuisine;
  diet: Diet; // the most restrictive diet this meal fits
  quick: boolean; // about 15 minutes or less, or no cooking
  contexts: Context[];
  where?: string; // for away-from-home contexts: what to look for (generic, never a business name)
  instructions: string;
  parts: Part[];
}

const p = (ref: string, qty: number, unit: string, extra: Partial<Part> = {}): Part => ({ ref, qty, unit, ...extra });
const HOME: Context[] = ["home"];

export const MEAL_BANK: BankMeal[] = [
  // Breakfast
  { id: "yogurt-bowl", name: "Greek yogurt bowl with berries and walnuts", slots: ["breakfast", "snack"], cuisine: "mediterranean", diet: "vegetarian", quick: true, contexts: ["home", "work", "grocery"], where: "A plain Greek yogurt cup, a pack of berries and nuts from any grocery store.", instructions: "Top the yogurt with berries, walnuts and a drizzle of honey.", parts: [p("greek-yogurt-nonfat", 1, "cup"), p("blueberries", 0.5, "cup"), p("walnuts", 14, "g"), p("honey", 1, "tsp", { scale: false })] },
  { id: "eggs-toast", name: "Eggs with wholegrain toast, avocado and tomato", slots: ["breakfast"], cuisine: "american", diet: "vegetarian", quick: true, contexts: HOME, instructions: "Cook the eggs over-easy or hard-boil them; serve with toast, sliced avocado and tomato.", parts: [p("egg", 2, "large", { whole: true }), p("bread-wholewheat", 1, "slice", { whole: true }), p("avocado", 35, "g"), p("tomato", 0.5, "medium", { scale: false })] },
  { id: "med-breakfast", name: "Mediterranean breakfast plate (eggs, feta, olives)", slots: ["breakfast"], cuisine: "mediterranean", diet: "vegetarian", quick: true, contexts: HOME, instructions: "Hard-boiled or over-easy eggs with feta, olives, cucumber, tomato and warm pita.", parts: [p("egg", 2, "large", { whole: true }), p("feta", 28, "g"), p("olives", 5, "piece", { whole: true }), p("cucumber", 0.5, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("pita-ww", 0.5, "piece")] },
  { id: "veg-omelette", name: "Spinach, pepper and feta omelette with toast", slots: ["breakfast"], cuisine: "mediterranean", diet: "vegetarian", quick: true, contexts: HOME, instructions: "Sauté spinach and pepper in olive oil, add beaten eggs and feta, fold; serve with toast.", parts: [p("egg", 3, "large", { whole: true }), p("spinach", 1, "cup", { scale: false }), p("bell-pepper", 0.5, "cup", { scale: false }), p("feta", 14, "g"), p("bread-wholewheat", 1, "slice", { whole: true }), p("olive-oil", 1, "tsp")] },
  { id: "oatmeal-pb", name: "Oatmeal with banana and peanut butter", slots: ["breakfast"], cuisine: "american", diet: "vegetarian", quick: true, contexts: ["home", "work"], instructions: "Cook oats with milk; top with sliced banana and peanut butter.", parts: [p("oats", 40, "g"), p("milk-2", 0.75, "cup"), p("banana", 0.5, "medium"), p("peanut-butter", 1, "tbsp")] },
  { id: "protein-smoothie", name: "Banana protein smoothie", slots: ["breakfast", "snack"], cuisine: "any", diet: "vegetarian", quick: true, contexts: ["home", "work", "traveling"], instructions: "Blend protein powder, banana, milk and peanut butter with ice.", parts: [p("whey", 1, "scoop", { whole: true }), p("banana", 1, "medium"), p("milk-2", 1, "cup"), p("peanut-butter", 1, "tbsp")] },
  { id: "cottage-fruit", name: "Cottage cheese with strawberries and almonds", slots: ["breakfast", "snack"], cuisine: "any", diet: "vegetarian", quick: true, contexts: ["home", "work", "grocery"], where: "A cottage cheese cup and fresh fruit from any grocery store.", instructions: "Serve cottage cheese topped with sliced strawberries and almonds.", parts: [p("cottage-cheese", 1, "cup"), p("strawberries", 1, "cup"), p("almonds", 14, "g")] },
  { id: "tofu-scramble", name: "Tofu scramble with spinach and toast", slots: ["breakfast"], cuisine: "any", diet: "vegan", quick: true, contexts: HOME, instructions: "Crumble tofu into a pan with olive oil, spinach and tomato; season and serve with toast.", parts: [p("tofu", 150, "g"), p("spinach", 1, "cup", { scale: false }), p("tomato", 0.5, "medium", { scale: false }), p("bread-wholewheat", 1, "slice", { whole: true }), p("olive-oil", 1, "tsp")] },
  { id: "breakfast-burrito", name: "Egg and black bean breakfast burrito", slots: ["breakfast", "lunch"], cuisine: "mexican", diet: "vegetarian", quick: true, contexts: ["home", "takeout"], where: "Ask for eggs, beans and salsa in a tortilla, light on cheese.", instructions: "Scramble eggs, warm beans, wrap in a tortilla with cheese and diced tomato.", parts: [p("egg", 2, "large", { whole: true }), p("tortilla", 1, "piece", { whole: true }), p("black-beans", 0.25, "cup"), p("cheddar", 14, "g"), p("tomato", 0.5, "medium", { scale: false })] },
  { id: "egg-bagel", name: "Egg and cheese breakfast sandwich", slots: ["breakfast"], cuisine: "american", diet: "vegetarian", quick: true, contexts: ["traveling", "takeout", "restaurant"], where: "At a café or deli: an egg and cheese sandwich on a small bagel or English muffin, no hash browns.", instructions: "Egg and a slice of cheese on a small bagel.", parts: [p("bagel", 1, "small", { whole: true }), p("egg", 2, "large", { whole: true }), p("cheddar", 1, "slice", { whole: true, scale: false })] },
  { id: "yogurt-granola-cup", name: "Greek yogurt with granola and berries", slots: ["breakfast", "snack"], cuisine: "any", diet: "vegetarian", quick: true, contexts: ["grocery", "traveling", "work"], where: "A plain Greek yogurt cup, a small bag of granola and berries from any grocery or convenience store.", instructions: "Top yogurt with granola and berries.", parts: [p("greek-yogurt-nonfat", 170, "g"), p("granola", 30, "g"), p("blueberries", 0.5, "cup")] },

  // Lunch
  { id: "chicken-bulgur-bowl", name: "Grilled chicken bulgur bowl with feta", slots: ["lunch", "dinner"], cuisine: "mediterranean", diet: "any", quick: false, contexts: ["home", "work"], instructions: "Grill or pan-sear the chicken; serve over bulgur pilaf with cucumber, tomato, feta and olive oil.", parts: [p("chicken-breast", 120, "g"), p("bulgur", 0.75, "cup"), p("cucumber", 0.5, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("feta", 14, "g"), p("olive-oil", 1, "tsp")] },
  { id: "tuna-pita", name: "Tuna salad pita", slots: ["lunch"], cuisine: "mediterranean", diet: "pescatarian", quick: true, contexts: ["home", "work", "grocery", "traveling"], where: "A pouch or can of tuna, pita bread and a cucumber from any grocery or convenience store.", instructions: "Mix tuna with olive oil, lemon and herbs; stuff into pita with greens, tomato and cucumber.", parts: [p("tuna-water", 113, "g"), p("pita-ww", 1, "piece", { whole: true }), p("greens", 1, "cup", { scale: false }), p("tomato", 0.5, "medium", { scale: false }), p("cucumber", 0.5, "cup", { scale: false }), p("olive-oil", 1, "tsp")] },
  { id: "lentil-soup", name: "Red lentil soup with wholegrain bread", slots: ["lunch", "dinner"], cuisine: "mediterranean", diet: "vegan", quick: false, contexts: ["home", "work"], instructions: "Simmer lentils with onion, carrot and broth; finish with olive oil and lemon.", parts: [p("lentils", 1.25, "cup"), p("onion", 0.25, "medium", { scale: false }), p("carrot", 0.5, "medium", { scale: false }), p("olive-oil", 1, "tsp"), p("bread-wholewheat", 1, "slice", { whole: true })] },
  { id: "chicken-hummus-wrap", name: "Chicken and hummus wrap", slots: ["lunch"], cuisine: "mediterranean", diet: "any", quick: true, contexts: ["home", "work", "takeout", "traveling", "grocery"], where: "At a Mediterranean or sandwich shop, or a ready-made wrap from a grocery store: a grilled chicken wrap with hummus and salad, no fries.", instructions: "Fill a tortilla with sliced chicken, hummus, greens and tomato.", parts: [p("tortilla", 1, "large", { whole: true }), p("chicken-breast", 100, "g"), p("hummus", 2, "tbsp"), p("greens", 1, "cup", { scale: false }), p("tomato", 0.5, "medium", { scale: false })] },
  { id: "salmon-rice-bowl", name: "Salmon rice bowl with broccoli", slots: ["lunch", "dinner"], cuisine: "asian", diet: "pescatarian", quick: false, contexts: ["home", "takeout"], where: "At a poke or rice-bowl shop: salmon over rice with vegetables, sauce on the side.", instructions: "Roast or pan-sear salmon; serve over rice with steamed broccoli.", parts: [p("salmon", 120, "g"), p("rice-white", 0.75, "cup"), p("broccoli", 1, "cup", { scale: false })] },
  { id: "chickpea-salad", name: "Chickpea, cucumber and feta salad", slots: ["lunch"], cuisine: "mediterranean", diet: "vegetarian", quick: true, contexts: ["home", "work", "grocery"], where: "A can of chickpeas, a cucumber, tomatoes and a small pack of feta from any grocery store.", instructions: "Toss chickpeas, cucumber, tomato, greens and feta with olive oil, lemon and parsley.", parts: [p("chickpeas", 1, "cup"), p("cucumber", 0.5, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("feta", 28, "g"), p("greens", 1, "cup", { scale: false }), p("olive-oil", 2, "tsp")] },
  { id: "steak-salad", name: "Steak salad with roasted potatoes", slots: ["lunch", "dinner"], cuisine: "american", diet: "any", quick: false, contexts: ["home", "restaurant"], where: "At a grill restaurant: a steak salad with dressing on the side.", instructions: "Slice grilled steak over greens and tomato with roasted potatoes and a little olive oil.", parts: [p("steak", 120, "g"), p("greens", 2, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("potato", 0.5, "medium"), p("olive-oil", 1, "tsp")] },
  { id: "turkey-sandwich", name: "Turkey and cheese sandwich on wholegrain", slots: ["lunch"], cuisine: "american", diet: "any", quick: true, contexts: ["work", "grocery", "traveling", "takeout"], where: "At a deli or grocery store: a turkey sandwich on wholegrain with vegetables, light on mayo.", instructions: "Turkey, a slice of cheese, greens and tomato on wholegrain bread.", parts: [p("bread-wholewheat", 2, "slice", { whole: true }), p("turkey-deli", 85, "g"), p("cheddar", 1, "slice", { whole: true, scale: false }), p("greens", 0.5, "cup", { scale: false }), p("tomato", 0.5, "medium", { scale: false })] },
  { id: "rotisserie-salad", name: "Rotisserie chicken with salad and an apple", slots: ["lunch", "dinner"], cuisine: "any", diet: "any", quick: true, contexts: ["grocery", "traveling", "home"], where: "At a grocery store: rotisserie chicken (skin removed), a bagged salad and a piece of fruit.", instructions: "Remove the skin; serve with salad dressed with olive oil, and an apple.", parts: [p("rotisserie-chicken", 140, "g"), p("greens", 2, "cup", { scale: false }), p("olive-oil", 1, "tsp"), p("apple", 1, "medium", { whole: true, scale: false })] },
  { id: "grilled-chicken-salad", name: "Grilled chicken salad with pita", slots: ["lunch", "dinner"], cuisine: "mediterranean", diet: "any", quick: true, contexts: ["restaurant", "takeout", "work", "traveling"], where: "At most restaurants: a grilled chicken salad with dressing on the side.", instructions: "Grilled chicken over greens, tomato and cucumber with olive oil and lemon; half a pita.", parts: [p("chicken-breast", 140, "g"), p("greens", 2, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("cucumber", 0.5, "cup", { scale: false }), p("olive-oil", 1, "tbsp"), p("pita-ww", 0.5, "piece")] },
  { id: "burrito-bowl", name: "Chicken burrito bowl", slots: ["lunch", "dinner"], cuisine: "mexican", diet: "any", quick: false, contexts: ["home", "takeout", "restaurant"], where: "At a burrito shop: a bowl with chicken, rice, beans, salsa and lettuce; skip the chips and go light on cheese.", instructions: "Chicken over rice and black beans with tomato, a little cheese and avocado.", parts: [p("chicken-breast", 120, "g"), p("rice-white", 0.75, "cup"), p("black-beans", 0.5, "cup"), p("cheddar", 14, "g"), p("tomato", 0.5, "medium", { scale: false }), p("avocado", 35, "g")] },
  { id: "falafel-plate", name: "Falafel plate with hummus and salad", slots: ["lunch", "dinner"], cuisine: "mediterranean", diet: "vegan", quick: true, contexts: ["restaurant", "takeout"], where: "At a Middle Eastern or Mediterranean spot: a falafel plate with salad; half the pita.", instructions: "Falafel with hummus, greens, tomato and half a pita.", parts: [p("falafel", 4, "piece", { whole: true }), p("hummus", 3, "tbsp"), p("greens", 1, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("pita-ww", 0.5, "piece")] },

  // Snacks
  { id: "apple-pb", name: "Apple with peanut butter", slots: ["snack"], cuisine: "any", diet: "vegan", quick: true, contexts: ["home", "work", "grocery", "traveling"], instructions: "Slice the apple and dip in peanut butter.", parts: [p("apple", 1, "medium", { whole: true, scale: false }), p("peanut-butter", 1, "tbsp")] },
  { id: "eggs-cucumber", name: "Hard-boiled eggs with cucumber", slots: ["snack"], cuisine: "mediterranean", diet: "vegetarian", quick: true, contexts: ["home", "work", "grocery"], where: "Many grocery and convenience stores sell hard-boiled eggs.", instructions: "Hard-boiled eggs with cucumber slices and a pinch of salt.", parts: [p("egg", 2, "large", { whole: true }), p("cucumber", 1, "cup", { scale: false })] },
  { id: "almonds-orange", name: "Almonds and an orange", slots: ["snack"], cuisine: "any", diet: "vegan", quick: true, contexts: ["home", "work", "grocery", "traveling"], instructions: "A small handful of almonds with an orange.", parts: [p("almonds", 21, "g"), p("orange", 1, "medium", { whole: true, scale: false })] },
  { id: "hummus-veg", name: "Hummus with carrot and pepper sticks", slots: ["snack"], cuisine: "mediterranean", diet: "vegan", quick: true, contexts: ["home", "work", "grocery"], instructions: "Dip carrot and pepper sticks in hummus.", parts: [p("hummus", 4, "tbsp"), p("carrot", 1, "medium", { scale: false }), p("bell-pepper", 0.5, "cup", { scale: false })] },
  { id: "string-cheese-apple", name: "String cheese and an apple", slots: ["snack"], cuisine: "any", diet: "vegetarian", quick: true, contexts: ["work", "grocery", "traveling"], instructions: "One string cheese with an apple.", parts: [p("mozzarella", 1, "piece", { whole: true }), p("apple", 1, "medium", { whole: true, scale: false })] },
  { id: "protein-shake", name: "Protein shake with milk", slots: ["snack"], cuisine: "any", diet: "vegetarian", quick: true, contexts: ["home", "work", "traveling"], instructions: "Shake one scoop of protein powder with milk.", parts: [p("whey", 1, "scoop", { whole: true }), p("milk-2", 1, "cup")] },
  { id: "tuna-crackers", name: "Tuna with cucumber and wholegrain toast", slots: ["snack"], cuisine: "mediterranean", diet: "pescatarian", quick: true, contexts: ["home", "work"], instructions: "Tuna with lemon on a slice of toast with cucumber.", parts: [p("tuna-water", 70, "g"), p("bread-wholewheat", 1, "slice", { whole: true }), p("cucumber", 0.5, "cup", { scale: false })] },

  // Dinner
  { id: "salmon-potatoes", name: "Grilled salmon with potatoes and green beans", slots: ["dinner"], cuisine: "mediterranean", diet: "pescatarian", quick: false, contexts: ["home", "restaurant"], where: "At a seafood or grill restaurant: grilled salmon with vegetables and a small side of potatoes.", instructions: "Grill or oven-roast the salmon; roast the potato; steam or sauté the green beans in olive oil.", parts: [p("salmon", 150, "g"), p("potato", 1, "medium"), p("green-beans", 1, "cup", { scale: false }), p("olive-oil", 1, "tsp")] },
  { id: "souvlaki-plate", name: "Chicken souvlaki plate with rice and salad", slots: ["dinner", "lunch"], cuisine: "mediterranean", diet: "any", quick: false, contexts: ["home", "restaurant", "takeout"], where: "At a Greek restaurant: a chicken souvlaki plate with salad instead of fries.", instructions: "Marinate and grill chicken skewers; serve with rice, salad and a spoon of yogurt.", parts: [p("chicken-breast", 150, "g"), p("rice-white", 0.75, "cup"), p("greens", 1, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("cucumber", 0.5, "cup", { scale: false }), p("greek-yogurt-nonfat", 0.25, "cup", { scale: false }), p("olive-oil", 1, "tsp")] },
  { id: "kofte-bulgur", name: "Lean beef köfte with bulgur pilaf and salad", slots: ["dinner"], cuisine: "mediterranean", diet: "any", quick: false, contexts: ["home", "restaurant"], where: "At a Turkish grill: köfte with salad and a small portion of bulgur or rice.", instructions: "Mix lean beef with grated onion, parsley and spices; shape and grill or air-fry. Serve with bulgur pilaf and salad.", parts: [p("ground-beef-90", 120, "g"), p("bulgur", 0.75, "cup"), p("tomato", 1, "medium", { scale: false }), p("cucumber", 0.5, "cup", { scale: false }), p("onion", 0.25, "medium", { scale: false }), p("olive-oil", 1, "tsp")] },
  { id: "cod-veg-rice", name: "Baked cod with roasted vegetables and rice", slots: ["dinner"], cuisine: "mediterranean", diet: "pescatarian", quick: false, contexts: HOME, instructions: "Bake cod with lemon and herbs; roast zucchini, peppers and onion in olive oil; serve with rice.", parts: [p("cod", 170, "g"), p("roasted-veg", 1.5, "cup", { scale: false }), p("rice-white", 0.5, "cup"), p("olive-oil", 2, "tsp")] },
  { id: "steak-sweet-potato", name: "Steak with sweet potato and broccoli", slots: ["dinner"], cuisine: "american", diet: "any", quick: false, contexts: ["home", "restaurant"], where: "At a steakhouse: a small sirloin with a plain baked potato and steamed vegetables.", instructions: "Pan-sear or grill the steak; bake the sweet potato; steam the broccoli.", parts: [p("steak", 150, "g"), p("sweet-potato", 1, "medium"), p("broccoli", 1, "cup", { scale: false }), p("olive-oil", 1, "tsp")] },
  { id: "shrimp-pasta", name: "Shrimp pasta with tomato and spinach", slots: ["dinner"], cuisine: "italian", diet: "pescatarian", quick: true, contexts: ["home", "restaurant"], where: "At an Italian restaurant: a shrimp pasta with a tomato sauce; ask for a half portion.", instructions: "Sauté shrimp in olive oil with garlic; toss with pasta, tomato and spinach; top with parmesan.", parts: [p("shrimp", 120, "g"), p("pasta", 1, "cup"), p("tomato", 1, "medium", { scale: false }), p("spinach", 1, "cup", { scale: false }), p("olive-oil", 2, "tsp"), p("parmesan", 1, "tbsp", { scale: false })] },
  { id: "chickpea-stew", name: "Chickpea and vegetable stew with rice", slots: ["dinner", "lunch"], cuisine: "mediterranean", diet: "vegan", quick: false, contexts: ["home", "work"], instructions: "Simmer chickpeas with roasted vegetables and tomato; serve over rice.", parts: [p("chickpeas", 1, "cup"), p("roasted-veg", 1.5, "cup", { scale: false }), p("tomato", 1, "medium", { scale: false }), p("rice-white", 0.5, "cup"), p("olive-oil", 2, "tsp")] },
  { id: "tofu-stir-fry", name: "Tofu and vegetable stir-fry with rice", slots: ["dinner"], cuisine: "asian", diet: "vegan", quick: true, contexts: ["home", "takeout"], where: "At an Asian takeout: steamed tofu and vegetables with a small rice, sauce on the side.", instructions: "Stir-fry tofu and mixed vegetables in a little oil; serve with rice.", parts: [p("tofu", 150, "g"), p("roasted-veg", 1.5, "cup", { scale: false }), p("rice-white", 0.75, "cup"), p("olive-oil", 2, "tsp")] },
  { id: "chicken-thigh-potatoes", name: "Roast chicken thigh with potatoes and salad", slots: ["dinner"], cuisine: "american", diet: "any", quick: false, contexts: HOME, instructions: "Roast chicken thighs and potato wedges with olive oil and herbs; serve with salad.", parts: [p("chicken-thigh", 130, "g"), p("potato", 1, "medium"), p("greens", 1, "cup", { scale: false }), p("olive-oil", 2, "tsp")] },
  { id: "sea-bass-bulgur", name: "Sea bass with bulgur and sautéed spinach", slots: ["dinner"], cuisine: "mediterranean", diet: "pescatarian", quick: false, contexts: ["home", "restaurant"], where: "At a seafood restaurant: grilled sea bass with greens and a small grain side.", instructions: "Pan-sear or grill sea bass; serve with bulgur and spinach sautéed in olive oil and garlic.", parts: [p("sea-bass", 160, "g"), p("bulgur", 0.75, "cup"), p("spinach", 1, "cup", { scale: false }), p("olive-oil", 2, "tsp")] },
];

const DIET_RANK: Record<Diet, number> = { any: 0, pescatarian: 1, vegetarian: 2, vegan: 3 };
/** Whether a meal fits the user's diet (a vegan meal fits everyone). */
export function fitsDiet(meal: BankMeal, diet: Diet): boolean {
  return DIET_RANK[meal.diet] >= DIET_RANK[diet];
}

/** Build ingredient lines at `factor` × the base recipe, with values from reference foods. */
export function buildLines(meal: BankMeal, factor = 1): Omit<IngredientLine, "id">[] {
  return meal.parts.map((part, i) => {
    const food = referenceFood(part.ref);
    const f = part.scale === false ? 1 : factor;
    let qty = part.qty * f;
    qty = part.whole ? Math.max(1, Math.round(qty)) : roundQuantity(qty, part.unit);
    const grams = gramsFor(food, qty, part.unit) ?? 0;
    const n = nutrientsForGrams(food, grams);
    return {
      name: food.name,
      quantity: qty,
      unit: part.unit,
      portion_text: `${formatQuantity(qty)} ${part.unit}`,
      grams: Math.round(grams),
      ...n,
      nutrition_source: "usda" as const,
      confidence: "medium" as const,
      grocery_category: food.category,
      position: i,
    };
  });
}

export function bankKcal(meal: BankMeal, factor = 1): { kcal: number; protein_g: number } {
  const lines = buildLines(meal, factor);
  return { kcal: lines.reduce((a, l) => a + l.kcal, 0), protein_g: lines.reduce((a, l) => a + l.protein_g, 0) };
}

/** Factor (within limits) that brings a bank meal closest to `kcal`. */
export function fitFactor(meal: BankMeal, kcal: number, min = 0.6, max = 1.8): number {
  const base = bankKcal(meal, 1).kcal;
  if (base <= 0) return 1;
  const raw = Math.min(max, Math.max(min, kcal / base));
  return Math.round(raw * 20) / 20;
}
