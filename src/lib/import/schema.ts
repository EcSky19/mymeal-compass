import { z } from "zod";

export const mealSlotSchema = z.enum(["breakfast", "lunch", "snack", "dinner", "extra"]);
export const nutritionSourceSchema = z.enum(["imported", "usda", "open_food_facts", "restaurant", "user", "ai_estimate", "calculated"]);
export const confidenceSchema = z.enum(["high", "medium", "low"]);
export const groceryCategorySchema = z.enum([
  "meat_poultry", "seafood", "dairy", "fruits", "vegetables", "grains_bread", "nuts", "oils_seasonings", "other",
]);

export const extractedIngredientSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().positive().max(100000),
  unit: z.string().min(1).max(40),
  portion_text: z.string().max(80).nullable().optional(),
  grams: z.number().nonnegative().nullable().optional(),
  kcal: z.number().nonnegative().max(10000),
  protein_g: z.number().nonnegative().max(1000),
  carbs_g: z.number().nonnegative().max(1000).nullable(),
  fat_g: z.number().nonnegative().max(1000).nullable(),
  nutrition_source: nutritionSourceSchema,
  confidence: confidenceSchema,
  grocery_category: groceryCategorySchema,
});

export const extractedMealSchema = z.object({
  day_of_week: z.number().int().min(1).max(7),
  slot: mealSlotSchema,
  name: z.string().min(1).max(200),
  scheduled_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  instructions: z.string().max(4000).nullable().optional(),
  image_url: z.string().url().nullable().optional(),
  stated_kcal: z.number().nonnegative().nullable().optional(),
  stated_protein_g: z.number().nonnegative().nullable().optional(),
  ingredients: z.array(extractedIngredientSchema).max(60),
});

export const extractedDaySchema = z.object({
  day_of_week: z.number().int().min(1).max(7),
  title: z.string().max(200).nullable().optional(),
  stated_kcal: z.number().nonnegative().nullable().optional(),
  stated_protein_g: z.number().nonnegative().nullable().optional(),
});

export const extractedPlanSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  notes: z.array(z.string().max(500)).max(40).default([]),
  days: z.array(extractedDaySchema).max(7).default([]),
  meals: z.array(extractedMealSchema).max(70),
});

export type ExtractedIngredient = z.infer<typeof extractedIngredientSchema>;
export type ExtractedMeal = z.infer<typeof extractedMealSchema>;
export type ExtractedPlan = z.infer<typeof extractedPlanSchema>;

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
