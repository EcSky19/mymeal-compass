import { z } from "zod";
import { isValidDate } from "./dates";
import { HttpError } from "./api";
import { confidenceSchema, groceryCategorySchema, mealSlotSchema, nutritionSourceSchema } from "./import/schema";

export const dateParam = (s: string) => {
  if (!isValidDate(s)) throw new HttpError(400, "Invalid date");
  return s;
};
export const uuid = z.string().uuid();
export const uuidParam = (s: string) => {
  if (!uuid.safeParse(s).success) throw new HttpError(400, "Invalid id");
  return s;
};
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const lineInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(100000),
  unit: z.string().trim().min(1).max(40),
  portion_text: z.string().max(80).nullable().optional(),
  grams: z.number().nonnegative().nullable().optional(),
  kcal: z.number().nonnegative().max(10000),
  protein_g: z.number().nonnegative().max(1000),
  carbs_g: z.number().nonnegative().max(1000).nullable(),
  fat_g: z.number().nonnegative().max(1000).nullable(),
  nutrition_source: nutritionSourceSchema,
  confidence: confidenceSchema,
  grocery_category: groceryCategorySchema.default("other"),
});

export const dayAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("complete"),
    meal_id: uuid,
    consumption: z.array(z.object({ ingredient_id: uuid, quantity: z.number().min(0).max(100000), unit: z.string().max(40).optional() })).max(60).optional(),
  }),
  z.object({ action: z.literal("undo"), meal_id: uuid }),
  z.object({ action: z.literal("skip"), meal_id: uuid }),
  z.object({ action: z.literal("reschedule"), meal_id: uuid, time: time.nullable() }),
  z.object({ action: z.literal("scale"), meal_id: uuid, factor: z.number().positive().max(10) }),
  z.object({
    action: z.literal("edit"),
    meal_id: uuid,
    name: z.string().trim().min(1).max(200).optional(),
    instructions: z.string().max(4000).nullable().optional(),
    lines: z.array(lineInput).min(1).max(60).optional(),
  }),
  z.object({
    action: z.literal("replace"),
    meal_id: uuid,
    source: z.enum(["plan", "favorite", "manual", "suggestion", "nearby"]),
    name: z.string().trim().min(1).max(200),
    instructions: z.string().max(4000).nullable().optional(),
    lines: z.array(lineInput).min(1).max(60),
    suggestion_id: uuid.optional(),
    option_id: z.string().max(400).optional(),
    /** Find Food Near Me: where the chosen option comes from (no coordinates). */
    nearby: z.object({
      context: z.enum(["restaurant", "grocery", "takeout"]),
      place_name: z.string().max(200),
      basis: z.enum(["menu_published", "menu_estimate", "typical"]),
      source_url: z.string().url().max(2000).nullable(),
    }).optional(),
  }),
  z.object({ action: z.literal("revert_replace"), meal_id: uuid }),
  z.object({
    action: z.literal("log_unplanned"),
    description: z.string().trim().min(1).max(500),
    kcal: z.number().min(0).max(10000),
    protein_g: z.number().min(0).max(1000),
    carbs_g: z.number().min(0).max(1000).nullable(),
    fat_g: z.number().min(0).max(1000).nullable(),
    replaces_meal_id: uuid.nullable().optional(),
    items: z.array(lineInput.omit({ id: true })).max(30).optional(),
  }),
  z.object({ action: z.literal("void_log"), log_id: uuid }),
  z.object({ action: z.literal("adjust_day"), meal_ids: z.array(uuid).min(1).max(12) }),
]);
export type DayAction = z.infer<typeof dayAction>;

export { mealSlotSchema };
