import "server-only";
import { z } from "zod";
import { gramsFor, matchReference, nutrientsForGrams } from "../foods/reference";
import type { ExtractedPlan } from "../import/schema";
import { allergenPrompt } from "../nutrition/allergens";
import { categorizeIngredient } from "../nutrition/categorize";
import type { IngredientLine, MealSlot } from "../nutrition/types";
import type { Context } from "../suggest/meal-bank";
import type { Budget, Candidate } from "../suggest/replacements";
import { claude, parseStructured, type Client } from "./claude";

const aiIngredient = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  grams: z.number().describe("edible weight in grams"),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
});

/** Re-total AI ingredients in code: reference values when the food is known, else the AI estimate. */
export function normalizeAiIngredient(i: z.infer<typeof aiIngredient>): Omit<IngredientLine, "id"> {
  const ref = matchReference(i.name);
  const quantity = i.quantity > 0 ? i.quantity : 1;
  const unit = i.unit?.trim() || "serving";
  const grams = i.grams > 0 ? i.grams : ref ? gramsFor(ref.food, quantity, unit) : null;
  if (ref && grams) {
    return { name: i.name, quantity, unit, grams: Math.round(grams), ...nutrientsForGrams(ref.food, grams), nutrition_source: "usda", confidence: "medium", grocery_category: ref.food.category };
  }
  const r1 = (n: number) => Math.max(0, Math.round(n * 10) / 10);
  return {
    name: i.name, quantity, unit, grams: grams ? Math.round(grams) : null,
    kcal: r1(i.kcal), protein_g: r1(i.protein_g), carbs_g: r1(i.carbs_g), fat_g: r1(i.fat_g),
    nutrition_source: "ai_estimate", confidence: "low", grocery_category: categorizeIngredient(i.name),
  };
}

const SAFETY = `Safety rules (always):
- Never suggest skipping meals, fasting to compensate, extreme restriction, purging or exercise to "burn off" food.
- Never name a specific restaurant, chain, store or menu item; describe what to look for instead ("a grilled chicken salad at a deli").
- Never invent prices, opening hours or availability.
- Follow the allergy list strictly. When unsure whether a dish contains an allergen, don't suggest it.`;

const ideasSchema = z.object({
  ideas: z.array(z.object({
    name: z.string(),
    where: z.string().nullable().describe("generic description of where to get it, or null at home"),
    instructions: z.string().nullable(),
    ingredients: z.array(aiIngredient),
  })),
});

const CONTEXT_TEXT: Record<Context, string> = {
  home: "at home, with a normal kitchen",
  work: "at work: portable, no or minimal cooking (microwave at most)",
  traveling: "while traveling: airport, hotel, gas station or convenience store",
  restaurant: "at a sit-down restaurant",
  grocery: "from a grocery store, ready to eat or minimal prep",
  takeout: "as takeout or delivery",
};

export async function aiReplacementIdeas(
  input: { slot: MealSlot; context: Context; budget: Budget; original: string; note?: string | null; cuisines: string[]; liked: string[]; allergens: string[]; excluded: string[]; policyNotes: string[] },
  client?: Client,
): Promise<Candidate[]> {
  const prompt = [
    `Suggest 4 different ${input.slot} options to replace "${input.original}", eaten ${CONTEXT_TEXT[input.context]}.`,
    `Each should be about ${input.budget.kcal} kcal (±10 %) with at least ${Math.round(input.budget.protein_g * 0.85)} g protein.`,
    input.cuisines.length ? `Preferred cuisines: ${input.cuisines.join(", ")}.` : "",
    input.liked.length ? `Foods they enjoy: ${input.liked.slice(0, 25).join(", ")}.` : "",
    allergenPrompt({ allergens: input.allergens, excluded_ingredients: input.excluded }),
    input.note ? `Their note: ${input.note.slice(0, 300)}` : "",
    ...input.policyNotes,
    "List ingredients with realistic portions and gram weights.",
  ].filter(Boolean).join("\n");
  const parsed = await parseStructured({ system: `You suggest practical meal replacements for a nutrition app.\n${SAFETY}`, content: prompt, schema: ideasSchema, maxTokens: 12000, effort: "low" }, client ?? claude());
  return (parsed?.ideas ?? []).slice(0, 6).map((idea, i) => ({
    id: `ai:${i}`,
    source: "ai" as const,
    name: idea.name,
    slot: input.slot,
    where: idea.where,
    instructions: idea.instructions,
    lines: idea.ingredients.filter((x) => x.name.trim()).slice(0, 20).map(normalizeAiIngredient),
    contexts: [input.context],
    scalable: true,
  }));
}

const planSchema = z.object({
  name: z.string(),
  meals: z.array(z.object({
    day_of_week: z.number().int().describe("1 = Monday … 7 = Sunday"),
    slot: z.enum(["breakfast", "lunch", "snack", "dinner"]),
    name: z.string(),
    instructions: z.string(),
    ingredients: z.array(aiIngredient),
  })),
});

/** AI-written week. Values are re-totalled in code; the caller guards allergens afterwards. */
export async function aiGeneratePlan(
  input: { calories: number; protein_min: number; protein_max: number; style: string; diet: string; cuisines: string[]; liked: string[]; allergens: string[]; excluded: string[]; methods: string[];
    avoidMethods?: string[]; dislikedCuisines?: string[]; mustHave?: string[]; policyNotes: string[] },
  client?: Client,
): Promise<ExtractedPlan> {
  const prompt = [
    `Write a 7-day meal plan (breakfast, lunch, snack, dinner every day) for about ${input.calories} kcal and ${input.protein_min}–${input.protein_max} g protein a day.`,
    `Style: ${input.style}. Diet: ${input.diet}.`,
    input.cuisines.length ? `Preferred cuisines: ${input.cuisines.join(", ")}.` : "",
    input.liked.length ? `Foods they enjoy: ${input.liked.slice(0, 30).join(", ")}.` : "",
    input.dislikedCuisines?.length ? `Cuisines they don't like (do not use): ${input.dislikedCuisines.join(", ")}.` : "",
    input.mustHave?.length ? `Must include each of these at least once during the week: ${input.mustHave.join(", ")}.` : "",
    input.methods.length ? `Cooking methods they prefer (favour these): ${input.methods.join(", ")}.` : "",
    input.avoidMethods?.length ? `Cooking methods to never use: ${input.avoidMethods.join(", ")}. Any other method is fine.` : "",
    allergenPrompt({ allergens: input.allergens, excluded_ingredients: input.excluded }),
    ...input.policyNotes,
    "Use common, affordable ingredients. Repeat a few meals across the week to keep shopping simple. Give each ingredient a realistic portion and gram weight.",
  ].filter(Boolean).join("\n");
  const p = await parseStructured({ system: `You are a registered-dietitian-style meal planner for a nutrition app.\n${SAFETY}`, content: prompt, schema: planSchema, maxTokens: 32000, effort: "medium" }, client ?? claude());
  if (!p || p.meals.length === 0) throw new Error("The AI didn't return a plan");
  return {
    name: p.name || "My generated plan",
    description: `Generated by AI for ${input.calories} kcal and ${input.protein_min}–${input.protein_max} g protein. Values were re-calculated from reference foods where possible; review everything before using it.`,
    notes: ["AI-written plan. Values marked AI estimate are approximate."],
    days: [],
    meals: p.meals
      .filter((m) => m.day_of_week >= 1 && m.day_of_week <= 7)
      .slice(0, 56)
      .map((m) => ({
        day_of_week: m.day_of_week,
        slot: m.slot,
        name: m.name,
        scheduled_time: null,
        instructions: m.instructions,
        image_url: null,
        stated_kcal: null,
        stated_protein_g: null,
        ingredients: m.ingredients.slice(0, 20).map(normalizeAiIngredient).map((l) => ({
          name: l.name, quantity: l.quantity, unit: l.unit, portion_text: null, grams: l.grams ?? null,
          kcal: l.kcal, protein_g: l.protein_g, carbs_g: l.carbs_g, fat_g: l.fat_g,
          nutrition_source: l.nutrition_source, confidence: l.confidence, grocery_category: l.grocery_category ?? "other",
        })),
      })),
  };
}
