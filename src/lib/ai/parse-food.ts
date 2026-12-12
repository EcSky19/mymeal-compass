import "server-only";
import type OpenAI from "openai";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { env } from "../env";
import { gramsFor, matchReference, nutrientsForGrams } from "../foods/reference";
import { categorizeIngredient } from "../nutrition/categorize";
import { summarizeItems, type ParsedFood, type ParsedFoodItem } from "../logging/parse";
import { openai } from "./openai";

const aiItem = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  grams: z.number().nullable().describe("estimated edible weight in grams"),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number().nullable(),
  fat_g: z.number().nullable(),
  basis: z.enum(["label", "restaurant_published", "typical_recipe", "rough_guess"]),
  confidence: z.enum(["high", "medium", "low"]),
  assumption: z.string().nullable().describe("what you assumed about size, recipe or brand, in under 15 words"),
});
const aiResult = z.object({
  items: z.array(aiItem),
  clarifying_question: z.string().nullable().describe("one short question if a detail would change the estimate a lot, else null"),
});

const INSTRUCTIONS = `You estimate the nutrition of food a person says (or shows) they ate.
- Split the description into separate items. Keep the person's own words for names.
- Use USDA-style typical values. If a restaurant chain's published values are well known, you may use them and set basis=restaurant_published.
- Never invent brands, restaurants or menu items the person didn't mention.
- Give your best single estimate per item; state the main assumption (size, recipe) briefly.
- confidence: high only for packaged foods with known labels; medium for common foods with clear portions; low when size or recipe is unclear.
- Ask a clarifying question only when it would change calories by more than about 25%.
- Do not total the items; code does that.`;

type Client = Pick<OpenAI, "responses">;

/**
 * AI estimate for a free-text description or a food photo. Items that match a reference
 * food are re-calculated from reference values per gram, so the AI only supplies weights.
 */
export async function parseFoodWithAI(input: { text?: string | null; imageDataUrl?: string | null }, client: Client = openai()): Promise<ParsedFood> {
  const content: OpenAI.Responses.ResponseInputContent[] = [];
  if (input.text) content.push({ type: "input_text", text: input.text.slice(0, 2000) });
  if (input.imageDataUrl) content.push({ type: "input_image", image_url: input.imageDataUrl, detail: "auto" });
  const res = await client.responses.parse({
    model: env.openaiModel,
    instructions: INSTRUCTIONS,
    input: [{ role: "user", content }],
    text: { format: zodTextFormat(aiResult, "food_estimate") },
  });
  const parsed = res.output_parsed;
  if (!parsed || parsed.items.length === 0) throw new Error("The AI couldn't identify any food");
  return summarizeItems(parsed.items.slice(0, 20).map(normalizeAiItem), "ai", parsed.clarifying_question);
}

export function normalizeAiItem(i: z.infer<typeof aiItem>): ParsedFoodItem {
  const quantity = i.quantity > 0 ? i.quantity : 1;
  const unit = i.unit?.trim() || "serving";
  const ref = i.basis === "label" || i.basis === "restaurant_published" ? null : matchReference(i.name);
  if (ref) {
    const grams = i.grams && i.grams > 0 ? i.grams : gramsFor(ref.food, quantity, unit);
    if (grams) {
      return {
        name: i.name,
        quantity,
        unit,
        grams: Math.round(grams),
        ...nutrientsForGrams(ref.food, grams),
        nutrition_source: "usda",
        confidence: i.confidence === "high" ? "medium" : i.confidence,
        grocery_category: ref.food.category,
        reference_id: ref.food.id,
        assumption: i.assumption ?? `Typical values for ${ref.food.name.toLowerCase()}.`,
      };
    }
  }
  return {
    name: i.name,
    quantity,
    unit,
    grams: i.grams && i.grams > 0 ? Math.round(i.grams) : null,
    kcal: Math.max(0, Math.round(i.kcal * 10) / 10),
    protein_g: Math.max(0, Math.round(i.protein_g * 10) / 10),
    carbs_g: i.carbs_g == null ? null : Math.max(0, Math.round(i.carbs_g * 10) / 10),
    fat_g: i.fat_g == null ? null : Math.max(0, Math.round(i.fat_g * 10) / 10),
    nutrition_source: i.basis === "restaurant_published" ? "restaurant" : "ai_estimate",
    confidence: i.basis === "rough_guess" ? "low" : i.confidence,
    grocery_category: categorizeIngredient(i.name),
    reference_id: null,
    assumption: i.assumption,
  };
}
