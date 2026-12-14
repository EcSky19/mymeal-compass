import type { PreferencesInput, TargetsInput } from "@/lib/services/profile";

export interface Preset {
  id: string;
  name: string;
  description: string;
  targets: TargetsInput;
  preferences: PreferencesInput;
}

const MEAL_TIMES = { breakfast: "08:00", lunch: "12:30", snack: "15:30", dinner: "19:00" };

/** Starting points offered during onboarding. Everything stays editable in Settings. */
export const PRESETS: Preset[] = [
  {
    id: "mediterranean-weight-loss",
    name: "Mediterranean weight loss",
    description: "About 1,750 kcal, 115–130 g protein. Greek, Turkish and Mediterranean dishes; grilled, roasted and air-fried.",
    targets: { calories_kcal: 1750, protein_min_g: 115, protein_max_g: 130 },
    preferences: {
      preferred_cuisines: ["Greek", "Turkish", "Mediterranean"],
      disliked_cuisines: [],
      must_have_foods: [],
      liked_foods: [
        "Greek yogurt", "Feta cheese at breakfast", "Black and green olives at breakfast", "Eggs over-easy or hard-boiled",
        "Grilled chicken", "Lean steak", "Lean beef köfte", "Salmon", "Cod", "Sea bass", "Tuna in olive oil", "Bulgur", "Rice",
        "Potatoes", "Sweet potatoes", "Wholegrain bread and pita", "Fresh vegetables", "Berries", "Nuts", "Parsley", "Onions",
        "Garlic", "Chives", "Scallions",
      ],
      allergens: [],
      excluded_ingredients: ["Oats", "Cottage cheese", "Turkey breast", "Turkey meatballs", "Quinoa", "Almond butter"],
      cooking_methods: ["Grilling", "Air-frying", "Oven-roasting", "Pan-searing", "Sautéing", "Bulgur and rice pilaf with broth"],
      avoid_cooking_methods: ["Boiling in plain water (except hard-boiled eggs)"],
      egg_styles: ["Over-easy", "Hard-boiled"],
      dietary_notes: null,
      meal_times: MEAL_TIMES,
    },
  },
  {
    id: "balanced",
    name: "Balanced, high protein",
    description: "A general starting point: 2,000 kcal and 100–140 g protein, no exclusions.",
    targets: { calories_kcal: 2000, protein_min_g: 100, protein_max_g: 140 },
    preferences: {
      preferred_cuisines: [], liked_foods: [], disliked_cuisines: [], must_have_foods: [], excluded_ingredients: [], allergens: [], cooking_methods: [], avoid_cooking_methods: [], egg_styles: [],
      dietary_notes: null, meal_times: MEAL_TIMES,
    },
  },
  {
    id: "blank",
    name: "Start from scratch",
    description: "Set your own targets and preferences.",
    targets: { calories_kcal: 2000, protein_min_g: 80, protein_max_g: 120 },
    preferences: {
      preferred_cuisines: [], liked_foods: [], disliked_cuisines: [], must_have_foods: [], excluded_ingredients: [], allergens: [], cooking_methods: [], avoid_cooking_methods: [], egg_styles: [],
      dietary_notes: null, meal_times: MEAL_TIMES,
    },
  },
];
