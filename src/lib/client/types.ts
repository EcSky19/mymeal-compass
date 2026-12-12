export type { DayDTO, DayMealDTO } from "@/lib/services/day";
export type { ExtractedPlan, ExtractedMeal, ExtractedIngredient } from "@/lib/import/schema";
export type { PlanValidation, ValidationIssue } from "@/lib/nutrition/validate";
export type { IngredientLine, MealSlot, Nutrients } from "@/lib/nutrition/types";

export interface Me {
  user: { id: string; email: string | null };
  profile: {
    id: string;
    display_name: string | null;
    timezone: string;
    unit_system: "us" | "metric";
    sex: "female" | "male" | "other" | "unspecified" | null;
    birth_year: number | null;
    height_cm: number | null;
    starting_weight_kg: number | null;
    goal_weight_kg: number | null;
    primary_goal: "weight_loss" | "maintenance" | "muscle_gain" | "general_health";
    onboarding_completed_at: string | null;
    theme: "system" | "light" | "dark";
  } | null;
  preferences: {
    preferred_cuisines: string[];
    liked_foods: string[];
    excluded_ingredients: string[];
    cooking_methods: string[];
    avoid_cooking_methods: string[];
    egg_styles: string[];
    dietary_notes: string | null;
    meal_times: Record<string, string>;
  } | null;
  targets: { calories_kcal: number; protein_min_g: number; protein_max_g: number };
  today: string;
  latest_weight: { weight_kg: number; measured_on: string } | null;
  active_template: { id: string; name: string } | null;
  features: { ai: boolean; storage: boolean };
}
