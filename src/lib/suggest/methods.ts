/**
 * Cooking methods and cuisines as plain words, matched against meal names and instructions.
 * Pure, no I/O. Users type preferences freely ("Air-frying", "no deep fried food"), so both
 * their words and the meal text are mapped onto the same small set of methods.
 */
import type { Cuisine } from "./meal-bank";

export const METHOD_PATTERNS: Record<string, RegExp> = {
  grilling: /grill|barbecue|bbq/,
  roasting: /roast|\bbak(e|ed|ing)\b|oven/,
  "air-frying": /air[- ]?fr(y|ied|ying|yer)/,
  "pan-searing": /sear/,
  sauteing: /saut[eé]/,
  steaming: /steam/,
  // Hard- and soft-boiled eggs are their own thing, so "no boiling" doesn't drop egg breakfasts.
  boiling: /(?<!hard[- ])(?<!soft[- ])boil/,
  "simmering and stewing": /simmer|stew|slow[- ]?cook|braise/,
  "stir-frying": /stir[- ]?fr(y|ied|ying)/,
  "deep-frying": /deep[- ]?fr(y|ied|ying)|(?<!air[- ]?)(?<!air)(?<!stir[- ]?)\bfr(y|ied|ying)\b/,
  "no cooking": /no[- ]?cook|\braw\b/,
};

/** The methods a piece of text mentions. */
export function methodsIn(text: string): Set<string> {
  const t = text.toLowerCase();
  return new Set(Object.entries(METHOD_PATTERNS).filter(([, re]) => re.test(t)).map(([m]) => m));
}

/**
 * Whether a meal uses one of the given methods. A preference that names no known method
 * falls back to a plain word match against the meal text.
 */
export function usesAnyMethod(mealText: string, methods: string[]): boolean {
  if (!methods.length) return false;
  const text = mealText.toLowerCase();
  const inMeal = methodsIn(text);
  return methods.some((m) => {
    const wanted = methodsIn(m);
    if (wanted.size) return [...wanted].some((w) => inMeal.has(w));
    const word = m.toLowerCase().trim();
    return word.length > 2 && text.includes(word);
  });
}

export const CUISINE_WORDS: Record<string, Cuisine> = {
  mediterranean: "mediterranean", greek: "mediterranean", turkish: "mediterranean", "middle eastern": "mediterranean", lebanese: "mediterranean",
  italian: "italian", mexican: "mexican", american: "american", japanese: "asian", chinese: "asian", korean: "asian", thai: "asian", asian: "asian", indian: "asian",
};

export function cuisinesFrom(words: string[]): Set<Cuisine> {
  return new Set(words.map((c) => CUISINE_WORDS[c.toLowerCase().trim()]).filter(Boolean));
}

/** Whether a must-have food appears in a meal's name or ingredients. */
export function mentionsFood(text: string, food: string): boolean {
  const t = text.toLowerCase();
  const f = food.toLowerCase().trim();
  if (!f) return false;
  if (t.includes(f)) return true;
  // "lentils" ↔ "lentil", "eggs" ↔ "egg"
  const stem = f.replace(/(es|s)$/, "");
  return stem.length > 2 && t.includes(stem);
}
