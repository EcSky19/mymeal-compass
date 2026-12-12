import type { GroceryCategory } from "./types";

const RULES: [GroceryCategory, RegExp][] = [
  ["seafood", /\b(salmon|cod|sea ?bass|tuna|shrimp|prawn|sardine|mackerel|trout|fish|halibut|octopus|calamari|squid|anchov)/i],
  ["meat_poultry", /\b(chicken|beef|steak|sirloin|k[öo]fte|lamb|pork|turkey|veal|mince|ground meat|sausage|bacon|ham|souvlaki)/i],
  ["dairy", /\b(yogurt|yoghurt|feta|cheese|milk|labneh|kefir|butter|cream|tzatziki|halloumi|eggs?\b|ayran)/i],
  ["nuts", /\b(walnut|almond|pistachio|cashew|hazelnut|pecan|peanut|nut\b|nuts\b|seeds?|tahini)/i],
  ["grains_bread", /\b(bread|toast|pita|bulgur|rice|pasta|couscous|freekeh|barley|wrap|tortilla|cracker|potato|sweet potato|noodle|flour)/i],
  ["fruits", /\b(berr|blueberr|strawberr|raspberr|kiwi|apple|banana|orange|pear|grape|fig|date|apricot|peach|plum|melon|pomegranate|cherr|mango|lemon|lime)/i],
  ["oils_seasonings", /\b(olive oil|oil\b|vinegar|salt|pepper|spice|cumin|paprika|oregano|sumac|za'?atar|broth|stock|sauce|dressing|honey|garlic powder|cinnamon|herbs?\b)/i],
  ["vegetables", /\b(cucumber|tomato|onion|parsley|chive|scallion|spinach|zucchini|courgette|carrot|lettuce|pepper|eggplant|aubergine|garlic|mint|dill|cabbage|broccoli|cauliflower|kale|arugula|rocket|leek|celery|mushroom|olive|bean|chickpea|lentil|pea\b|peas\b|vegetable|salad)/i],
];

/** Rough grocery aisle for an ingredient name. Order matters: first match wins. */
export function categorizeIngredient(name: string): GroceryCategory {
  for (const [cat, re] of RULES) if (re.test(name)) return cat;
  return "other";
}
