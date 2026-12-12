export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner" | "extra";
export const MEAL_SLOTS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

export type MealStatus = "planned" | "completed" | "partial" | "modified" | "replaced" | "skipped";

export type NutritionSource =
  | "imported"
  | "usda"
  | "open_food_facts"
  | "restaurant"
  | "user"
  | "ai_estimate"
  | "calculated";

export type Confidence = "high" | "medium" | "low";

export type GroceryCategory =
  | "meat_poultry"
  | "seafood"
  | "dairy"
  | "fruits"
  | "vegetables"
  | "grains_bread"
  | "nuts"
  | "oils_seasonings"
  | "other";

/** Carbs and fat are null when the source did not provide them. */
export interface Nutrients {
  kcal: number;
  protein_g: number;
  carbs_g: number | null;
  fat_g: number | null;
}

export interface IngredientLine extends Nutrients {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  portion_text?: string | null;
  grams?: number | null;
  nutrition_source: NutritionSource;
  confidence: Confidence;
  grocery_category?: GroceryCategory;
  position?: number;
}

export interface Targets {
  calories_kcal: number;
  protein_min_g: number;
  protein_max_g: number;
}

/** How much of one planned ingredient line was eaten. */
export interface IngredientConsumption {
  ingredient_id: string;
  /** Quantity in `unit` (defaults to the line's unit). 0 = not eaten. */
  quantity: number;
  unit?: string;
}
