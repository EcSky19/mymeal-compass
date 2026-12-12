/**
 * Safety rules and the target calculator. Pure functions, shared by the server (which
 * enforces them) and the client (which explains them while the user types).
 *
 * The app is a planning tool, not medical advice. These rules keep suggestions inside
 * conservative, commonly used limits and send people to a clinician when it matters.
 */
import type { Targets } from "./types";

export type Sex = "female" | "male" | "other" | "unspecified" | null;
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Goal = "weight_loss" | "maintenance" | "muscle_gain" | "general_health";

export interface HealthScreening {
  pregnant_or_breastfeeding: boolean;
  eating_disorder_history: boolean;
  diabetes: boolean;
  glucose_lowering_medication: boolean;
  kidney_disease: boolean;
  glp1_medication: boolean;
  medical_supervision: boolean;
}

export const EMPTY_SCREENING: HealthScreening = {
  pregnant_or_breastfeeding: false,
  eating_disorder_history: false,
  diabetes: false,
  glucose_lowering_medication: false,
  kidney_disease: false,
  glp1_medication: false,
  medical_supervision: false,
};

export interface BodyProfile {
  sex: Sex;
  birth_year: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: ActivityLevel | null;
  goal: Goal;
}

export const MIN_AGE = 18;
/** Heights outside this range are almost always a unit mix-up (e.g. feet typed into an inches box). */
export const MIN_HEIGHT_CM = 120;
export const MAX_HEIGHT_CM = 230;
/** Common minimums for unsupervised calorie targets. */
export const CALORIE_FLOOR = { female: 1200, male: 1500 } as const;
/** Fastest weekly loss the app will plan for, as a share of body weight. */
export const MAX_WEEKLY_LOSS_FRACTION = 0.01;
/** ≈ kcal per kg of body weight change. */
export const KCAL_PER_KG = 7700;

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: "Mostly sitting (desk job, little exercise)",
  light: "Lightly active (walks, exercise 1–3 days a week)",
  moderate: "Moderately active (exercise 3–5 days a week)",
  active: "Very active (hard exercise 6–7 days a week)",
  very_active: "Extremely active (physical job plus training)",
};

export function ageFrom(birthYear: number | null, today: string): number | null {
  if (!birthYear) return null;
  return Number(today.slice(0, 4)) - birthYear;
}

export function calorieFloor(sex: Sex): number {
  return sex === "male" ? CALORIE_FLOOR.male : CALORIE_FLOOR.female;
}

/** Mifflin-St Jeor resting energy. "other"/unspecified uses the midpoint of the two equations. */
export function bmrMifflin(p: { sex: Sex; age: number; height_cm: number; weight_kg: number }): number {
  const base = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age;
  const s = p.sex === "male" ? 5 : p.sex === "female" ? -161 : -78;
  return base + s;
}

export interface TargetSuggestion {
  bmr: number;
  tdee: number;
  calories_kcal: number;
  protein_min_g: number;
  protein_max_g: number;
  weekly_change_kg: number; // negative = loss
  reference_weight_kg: number;
  steps: string[]; // the math, in plain words
  notes: string[];
}

export type SuggestionResult = { ok: true; suggestion: TargetSuggestion } | { ok: false; missing: string[] };

const round10 = (n: number) => Math.round(n / 10) * 10;
const round5 = (n: number) => Math.round(n / 5) * 5;

/**
 * Suggested daily calories and protein. The user still chooses the final numbers;
 * targets never change automatically.
 */
export function suggestTargets(p: BodyProfile, s: HealthScreening, today: string): SuggestionResult {
  const age = ageFrom(p.birth_year, today);
  const missing = [
    age == null && "birth year",
    !(p.height_cm && p.height_cm >= MIN_HEIGHT_CM && p.height_cm <= MAX_HEIGHT_CM) && "height",
    !p.weight_kg && "current weight",
    !p.activity_level && "activity level",
  ].filter((x): x is string => Boolean(x));
  if (missing.length) return { ok: false, missing };

  const weight = p.weight_kg!;
  const height = p.height_cm!;
  const bmr = bmrMifflin({ sex: p.sex, age: age!, height_cm: height, weight_kg: weight });
  const factor = ACTIVITY_FACTOR[p.activity_level!];
  const tdee = bmr * factor;
  const floor = calorieFloor(p.sex);
  const notes: string[] = [];
  const steps = [
    `Resting energy (Mifflin-St Jeor): about ${Math.round(bmr)} kcal a day.`,
    `× ${factor} for your activity level = about ${Math.round(tdee)} kcal to maintain your weight.`,
  ];

  let goal = p.goal;
  if (s.pregnant_or_breastfeeding && goal === "weight_loss") {
    goal = "general_health";
    notes.push("During pregnancy or breastfeeding the app doesn't plan a calorie deficit. Your care team can tell you what's right for you.");
  }

  let kcal = tdee;
  if (goal === "weight_loss") {
    // Default ≈ 0.75 % of body weight a week, at most 500 kcal a day, never faster than 1 %.
    let deficit = Math.min(500, (0.0075 * weight * KCAL_PER_KG) / 7);
    if (s.eating_disorder_history) {
      deficit = Math.min(deficit, tdee * 0.1);
      notes.push("Because of your history, the suggestion uses a gentle deficit. Please involve a clinician or dietitian.");
    }
    kcal = tdee - deficit;
    steps.push(`− ${Math.round(deficit)} kcal for steady weight loss.`);
  } else if (goal === "muscle_gain") {
    kcal = tdee + 250;
    steps.push("+ 250 kcal for lean muscle gain.");
  }
  if (kcal < floor) {
    if (!s.medical_supervision) {
      steps.push(`Raised to ${floor} kcal, the lowest target the app suggests without medical supervision.`);
      kcal = floor;
    }
  }
  if (kcal < tdee * 0.6 && goal === "weight_loss") {
    notes.push("Your maintenance needs are low, so even the minimum target is a large deficit. Consider talking to a dietitian.");
  }
  const calories = round10(kcal);

  // Protein per kg of a reference weight (adjusted down for higher BMI so targets stay realistic).
  const bmi = weight / (height / 100) ** 2;
  const reference = bmi >= 30 ? 27 * (height / 100) ** 2 : weight;
  let perKg: [number, number] =
    goal === "muscle_gain" ? [1.6, 2.2] : goal === "weight_loss" ? [1.2, 1.6] : [1.0, 1.4];
  if (s.glp1_medication) {
    perKg = [Math.max(perKg[0], 1.2), Math.max(perKg[1], 1.6)];
    notes.push("On GLP-1 medication, prioritising protein helps protect muscle while appetite is lower.");
  }
  if (s.kidney_disease) {
    perKg = [0.8, 0.8];
    notes.push("With kidney disease, protein needs are set by your care team. The suggestion uses 0.8 g per kg until you change it.");
  }
  let pMin = round5(perKg[0] * reference);
  let pMax = round5(perKg[1] * reference);
  // Protein can't exceed ~35 % of calories in a sensible plan.
  const cap = round5((calories * 0.35) / 4);
  pMax = Math.min(pMax, Math.max(cap, pMin));
  pMin = Math.min(pMin, pMax);
  steps.push(`Protein: ${perKg[0]}–${perKg[1]} g per kg of ${Math.round(reference)} kg${bmi >= 30 ? " (a reference weight for your height)" : ""} = ${pMin}–${pMax} g.`);

  if (s.diabetes || s.glucose_lowering_medication) {
    notes.push("With diabetes or glucose-lowering medication, check calorie and carbohydrate changes with your care team. The app never suggests skipping meals.");
  }

  return {
    ok: true,
    suggestion: {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      calories_kcal: calories,
      protein_min_g: pMin,
      protein_max_g: pMax,
      weekly_change_kg: Math.round((((calories - tdee) * 7) / KCAL_PER_KG) * 100) / 100,
      reference_weight_kg: Math.round(reference * 10) / 10,
      steps,
      notes,
    },
  };
}

export type IssueSeverity = "block" | "warn" | "info";
export interface SafetyIssue {
  code: string;
  severity: IssueSeverity;
  message: string;
}

export interface TargetAssessment {
  issues: SafetyIssue[];
  blocked: boolean;
  needs_acknowledgement: boolean;
  floor_kcal: number;
  tdee: number | null;
  weekly_change_kg: number | null;
}

/**
 * Checks chosen targets. "block" issues can't be saved; "warn" issues need the user to
 * confirm they've read them.
 */
export function assessTargets(t: Targets, p: BodyProfile, s: HealthScreening, today: string): TargetAssessment {
  const issues: SafetyIssue[] = [];
  const age = ageFrom(p.birth_year, today);
  const floor = calorieFloor(p.sex);

  if (age != null && age < MIN_AGE) {
    issues.push({ code: "under_18", severity: "block", message: "MyMeal Compass is for adults 18 and over. Please talk to a doctor or dietitian about nutrition goals." });
  }
  if (t.calories_kcal < floor) {
    issues.push(
      s.medical_supervision
        ? { code: "below_floor_supervised", severity: "warn", message: `${t.calories_kcal} kcal is below the usual minimum of ${floor} kcal. Only follow this with your clinician's guidance.` }
        : { code: "below_floor", severity: "block", message: `Targets below ${floor} kcal a day need medical supervision. If a clinician is supervising you, tick that box in Health & safety.` },
    );
  }

  let tdee: number | null = null;
  let weekly: number | null = null;
  const suggestion = suggestTargets(p, { ...s, pregnant_or_breastfeeding: false, eating_disorder_history: false }, today);
  if (suggestion.ok) {
    tdee = suggestion.suggestion.tdee;
    weekly = Math.round((((t.calories_kcal - tdee) * 7) / KCAL_PER_KG) * 100) / 100;
    const maxLoss = (p.weight_kg ?? 0) * MAX_WEEKLY_LOSS_FRACTION;
    if (weekly < 0 && -weekly > maxLoss + 0.01) {
      issues.push({
        code: "fast_loss",
        severity: s.medical_supervision ? "info" : "warn",
        message: `This target means losing about ${(-weekly).toFixed(1)} kg a week, faster than about 1 % of your body weight (${maxLoss.toFixed(1)} kg). Slower loss is easier to keep up and protects muscle.`,
      });
    }
    if (s.pregnant_or_breastfeeding && t.calories_kcal < tdee - 50) {
      issues.push({ code: "pregnancy_deficit", severity: "warn", message: "During pregnancy or breastfeeding, eating below maintenance isn't recommended without your care team's advice." });
    }
    if (s.eating_disorder_history && t.calories_kcal < tdee * 0.85) {
      issues.push({ code: "ed_deficit", severity: "warn", message: "This is a large deficit. With a history of disordered eating, please set targets with a clinician or dietitian." });
    }
  } else if (s.pregnant_or_breastfeeding && p.goal === "weight_loss") {
    issues.push({ code: "pregnancy_deficit", severity: "warn", message: "During pregnancy or breastfeeding, a weight-loss goal isn't recommended without your care team's advice." });
  }
  if (s.kidney_disease && p.weight_kg && t.protein_min_g > p.weight_kg * 1.0) {
    issues.push({ code: "kidney_protein", severity: "warn", message: "With kidney disease, high protein targets should be agreed with your care team." });
  }
  if (s.diabetes || s.glucose_lowering_medication) {
    issues.push({ code: "diabetes", severity: "info", message: "Check big changes in calories or carbohydrates with your care team, as medication doses may need adjusting." });
  }
  return {
    issues,
    blocked: issues.some((i) => i.severity === "block"),
    needs_acknowledgement: issues.some((i) => i.severity === "warn"),
    floor_kcal: floor,
    tdee,
    weekly_change_kg: weekly,
  };
}

/** Rules other features follow, derived from the screening. */
export interface SuggestionPolicy {
  calorie_floor_kcal: number;
  /** Smallest share of a planned flexible ingredient the adjustment engine may propose. */
  min_flex_factor: number;
  /** Proactively offer day adjustments (off for a history of disordered eating). */
  proactive_adjustments: boolean;
  never_skip_meals: true;
  /** Shown to the user. May name their conditions. */
  notes: string[];
  /** Condition-neutral rules for AI prompts: the screening answers themselves never leave the server. */
  ai_rules: string[];
}

export function suggestionPolicy(sex: Sex, s: HealthScreening): SuggestionPolicy {
  const notes: string[] = [];
  const ai_rules: string[] = ["Never suggest skipping meals, fasting, extreme restriction or exercise to compensate for food."];
  let minFlex = 0.6;
  if (s.diabetes || s.glucose_lowering_medication) {
    minFlex = 0.75;
    notes.push("Changes to carbohydrate portions stay modest and meals are never skipped or delayed (diabetes or glucose-lowering medication).");
    ai_rules.push("Keep carbohydrate portions steady and modest; never suggest delaying meals.");
  }
  if (s.eating_disorder_history) {
    minFlex = Math.max(minFlex, 0.8);
    notes.push("Suggestions stay gentle and don't push portion cuts.");
    ai_rules.push("Use gentle, non-judgmental language. Don't focus on restriction or numbers; if they mention compensating, encourage support from a clinician.");
  }
  if (s.pregnant_or_breastfeeding) {
    notes.push("The app won't propose eating below your plan.");
    ai_rules.push("Don't propose eating less than the planned amounts.");
  }
  if (s.kidney_disease) {
    notes.push("Protein portions aren't increased.");
    ai_rules.push("Don't increase protein portions.");
  }
  return {
    calorie_floor_kcal: s.medical_supervision ? 1000 : calorieFloor(sex),
    min_flex_factor: minFlex,
    proactive_adjustments: !s.eating_disorder_history,
    never_skip_meals: true,
    notes,
    ai_rules,
  };
}

/** Weekly change from a weight series (kg), using the first and last 7-day averages. */
export function weightTrendWarning(weights: { date: string; kg: number }[]): { weekly_kg: number; message: string } | null {
  if (weights.length < 4) return null;
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const days = (Date.parse(sorted.at(-1)!.date) - Date.parse(sorted[0].date)) / 864e5;
  if (days < 14) return null;
  const avg = (from: number, to: number) => {
    const xs = sorted.filter((w) => {
      const d = (Date.parse(w.date) - Date.parse(sorted[0].date)) / 864e5;
      return d >= from && d <= to;
    });
    return xs.reduce((a, w) => a + w.kg, 0) / xs.length;
  };
  const start = avg(0, 6);
  const end = avg(days - 6, days);
  const weekly = ((end - start) / (days - 6)) * 7;
  if (-weekly > start * MAX_WEEKLY_LOSS_FRACTION) {
    return {
      weekly_kg: Math.round(weekly * 100) / 100,
      message: `You've been losing about ${(-weekly).toFixed(1)} kg a week, faster than about 1 % of your body weight. Consider raising your calorie target a little, and check in with a doctor if you feel unwell.`,
    };
  }
  return null;
}
