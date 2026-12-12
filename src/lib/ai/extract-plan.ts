import "server-only";
import { z } from "zod";
import { categorizeIngredient } from "../nutrition/categorize";
import { extractedPlanSchema, type ExtractedPlan } from "../import/schema";
import { imageBlock, parseStructured, pdfBlock, type UserContent } from "./claude";

/**
 * Schema for structured outputs: every field is required and
 * nullable instead of optional. Converted to ExtractedPlan after parsing.
 */
const aiIngredient = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  portion_text: z.string().nullable(),
  grams: z.number().nullable(),
  kcal: z.number().nullable(),
  protein_g: z.number().nullable(),
  carbs_g: z.number().nullable(),
  fat_g: z.number().nullable(),
  values_from_document: z.boolean().describe("true only if kcal/protein for this ingredient were printed in the document"),
});
const aiMeal = z.object({
  day_of_week: z.number().int().describe("1 = Monday … 7 = Sunday"),
  slot: z.enum(["breakfast", "lunch", "snack", "dinner", "extra"]),
  name: z.string(),
  scheduled_time: z.string().nullable().describe("HH:MM 24h if stated"),
  instructions: z.string().nullable(),
  stated_kcal: z.number().nullable().describe("meal total as printed, else null"),
  stated_protein_g: z.number().nullable(),
  ingredients: z.array(aiIngredient),
});
const aiPlan = z.object({
  name: z.string(),
  description: z.string().nullable(),
  notes: z.array(z.string()),
  days: z.array(z.object({ day_of_week: z.number().int(), title: z.string().nullable(), stated_kcal: z.number().nullable(), stated_protein_g: z.number().nullable() })),
  meals: z.array(aiMeal),
});

const INSTRUCTIONS = `You extract weekly meal plans into structured data.
Rules:
- Copy dish names, ingredient names, quantities and units exactly as written. Do not invent meals or ingredients.
- day_of_week: Monday=1 … Sunday=7. If the plan has numbered days without names, Day 1 = Monday.
- Copy calories and macros per ingredient ONLY if printed in the document and set values_from_document=true.
- If a value is not printed, you may estimate it from standard USDA values and set values_from_document=false. Use null if you cannot estimate.
- stated_kcal / stated_protein_g: totals exactly as printed for the meal or day; null if not printed. Never compute them yourself.
- Ranges like "5–6 olives": quantity = midpoint, portion_text = the original text.
- Put cooking instructions in instructions; put general guidance in notes.`;

export async function extractPlanWithAI(input: { text?: string | null; imageDataUrl?: string | null; pdf?: Uint8Array | null; filename?: string | null }): Promise<ExtractedPlan> {
  const content: Exclude<UserContent, string> = [];
  if (input.pdf) content.push(pdfBlock(input.pdf));
  if (input.imageDataUrl) {
    const img = imageBlock(input.imageDataUrl);
    if (!img) throw new Error("Unsupported image type. Use JPEG, PNG, GIF or WebP.");
    content.push(img);
  }
  if (input.text && !input.pdf) content.push({ type: "text", text: `Document${input.filename ? ` (${input.filename})` : ""}:\n\n${input.text.slice(0, 120_000)}` });
  content.push({ type: "text", text: "Extract the meal plan from this document." });
  const parsed = await parseStructured({ system: INSTRUCTIONS, content, schema: aiPlan, maxTokens: 32000, effort: "medium" });
  if (!parsed) throw new Error("The AI could not read a meal plan from this file");
  return normalize(parsed);
}

function normalize(p: z.infer<typeof aiPlan>): ExtractedPlan {
  const plan: ExtractedPlan = {
    name: p.name || "Imported meal plan",
    description: p.description,
    notes: p.notes.slice(0, 40),
    days: p.days.filter((d) => d.day_of_week >= 1 && d.day_of_week <= 7),
    meals: p.meals
      .filter((m) => m.day_of_week >= 1 && m.day_of_week <= 7)
      .map((m) => ({
        day_of_week: m.day_of_week,
        slot: m.slot,
        name: m.name,
        scheduled_time: m.scheduled_time && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.scheduled_time) ? m.scheduled_time : null,
        instructions: m.instructions,
        image_url: null,
        stated_kcal: m.stated_kcal,
        stated_protein_g: m.stated_protein_g,
        ingredients: m.ingredients
          .filter((i) => i.quantity > 0)
          .map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit || "serving",
            portion_text: i.portion_text,
            grams: i.grams,
            kcal: Math.max(0, i.kcal ?? 0),
            protein_g: Math.max(0, i.protein_g ?? 0),
            carbs_g: i.carbs_g,
            fat_g: i.fat_g,
            nutrition_source: i.values_from_document ? ("imported" as const) : ("ai_estimate" as const),
            confidence: i.values_from_document ? ("high" as const) : i.kcal == null ? ("low" as const) : ("medium" as const),
            grocery_category: categorizeIngredient(i.name),
          })),
      })),
  };
  return extractedPlanSchema.parse(plan);
}

