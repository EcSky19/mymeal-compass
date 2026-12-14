import "server-only";
import type { Tx } from "../db/client";
import { withUser } from "../db/client";
import { features } from "../env";
import { HttpError } from "../api";
import { aiGeneratePlan, aiReplacementIdeas } from "../ai/suggest";
import { parseFoodWithAI } from "../ai/parse-food";
import { extractedPlanSchema, type ExtractedPlan } from "../import/schema";
import { parseFoodText, type ParsedFood } from "../logging/parse";
import { proposeAdjustment } from "../nutrition/adjust";
import { checkMeal } from "../nutrition/allergens";
import { validatePlan } from "../nutrition/validate";
import type { MealSlot } from "../nutrition/types";
import { generatePlan, libraryStyle, LIBRARY, mealText, SLOT_SHARE } from "../suggest/generate-plan";
import { usesAnyMethod } from "../suggest/methods";
import { buildLines, fitFactor, MEAL_BANK, type Context } from "../suggest/meal-bank";
import { bankCandidates, mealBudget, rankCandidates, type Candidate } from "../suggest/replacements";
import { loadDayForSuggestions } from "./day";
import { getCurrentTargets, getTimezone } from "./profile";
import { getPolicy } from "./safety";
import { localToday } from "../dates";

export interface UserPrefs {
  allergens: string[];
  excluded_ingredients: string[];
  liked_foods: string[];
  preferred_cuisines: string[];
  disliked_cuisines: string[];
  must_have_foods: string[];
  cooking_methods: string[];
  avoid_cooking_methods: string[];
  meal_times: Record<string, string>;
}

export async function getPrefs(tx: Tx, userId: string): Promise<UserPrefs> {
  const [p] = await tx`select allergens, excluded_ingredients, liked_foods, preferred_cuisines, disliked_cuisines, must_have_foods, cooking_methods,
    avoid_cooking_methods, meal_times from user_preferences where user_id = ${userId}`;
  return {
    allergens: p?.allergens ?? [],
    excluded_ingredients: p?.excluded_ingredients ?? [],
    liked_foods: p?.liked_foods ?? [],
    preferred_cuisines: p?.preferred_cuisines ?? [],
    disliked_cuisines: p?.disliked_cuisines ?? [],
    must_have_foods: p?.must_have_foods ?? [],
    cooking_methods: p?.cooking_methods ?? [],
    avoid_cooking_methods: p?.avoid_cooking_methods ?? [],
    meal_times: p?.meal_times ?? {},
  };
}

// ---------------------------------------------------------------------------
// Daily adjustment
// ---------------------------------------------------------------------------

export async function getAdjustment(userId: string, date: string) {
  return withUser(userId, async (tx) => {
    const { state, ctx, dto } = await loadDayForSuggestions(tx, userId, date);
    const proposal = proposeAdjustment(state, ctx.targets, { calorie_floor_kcal: ctx.policy.calorie_floor_kcal, min_flex_factor: ctx.policy.min_flex_factor });
    return { date, is_projection: dto.is_projection, proactive: ctx.policy.proactive_adjustments, proposal };
  });
}

// ---------------------------------------------------------------------------
// Replacement suggestions
// ---------------------------------------------------------------------------

export async function suggestReplacements(userId: string, date: string, mealId: string, context: Context, note: string | null) {
  const base = await withUser(userId, async (tx) => {
    const { state, ctx, dto } = await loadDayForSuggestions(tx, userId, date);
    const meal = state.meals.find((m) => m.id === mealId) ?? null;
    if (!meal) throw new HttpError(404, "Meal not found for this day");
    if (meal.status === "replaced") throw new HttpError(409, "This meal was already replaced", "replaced");
    const prefs = await getPrefs(tx, userId);
    const budget = mealBudget(state, ctx.targets, meal);
    // The user's own meals in the same slot (other days of the active plan) and favorites.
    const planMeals = dto.template_id
      ? await tx`
          select m.id, m.name, m.slot, m.instructions,
            coalesce(json_agg(json_build_object('name', i.name, 'quantity', i.quantity, 'unit', i.unit, 'grams', i.grams, 'kcal', i.kcal,
              'protein_g', i.protein_g, 'carbs_g', i.carbs_g, 'fat_g', i.fat_g, 'nutrition_source', i.nutrition_source,
              'confidence', i.confidence, 'grocery_category', i.grocery_category) order by i.position) filter (where i.id is not null), '[]') as lines
          from meals m left join meal_ingredients i on i.meal_id = m.id
          where m.template_id = ${dto.template_id} and m.slot = ${meal.slot}
          group by m.id`
      : [];
    const favorites = await tx`select id, name, slot, instructions, ingredients from favorite_meals where user_id = ${userId} order by created_at desc limit 30`;
    return { meal, ctx, prefs, budget, planMeals, favorites };
  });
  const { meal, ctx, prefs, budget } = base;
  const slot: MealSlot = meal.slot;

  const cands: Candidate[] = [
    ...base.planMeals.map((m) => ({ id: `plan:${m.id}`, source: "plan" as const, name: m.name as string, slot: m.slot as MealSlot, instructions: m.instructions as string | null, lines: m.lines, contexts: ["home"] as Context[], scalable: true })),
    ...base.favorites.map((f) => ({ id: `fav:${f.id}`, source: "favorite" as const, name: f.name as string, slot: (f.slot as MealSlot) ?? null, instructions: f.instructions as string | null, lines: f.ingredients, contexts: ["home", "work"] as Context[], scalable: true })),
    ...bankCandidates(slot, context, budget),
  ];
  let aiUsed = false;
  let aiError: string | null = null;
  if (features.ai() && (context !== "home" || note)) {
    try {
      cands.unshift(...(await aiReplacementIdeas({
        slot, context, budget, original: meal.name, note, cuisines: prefs.preferred_cuisines, liked: prefs.liked_foods,
        allergens: prefs.allergens, excluded: prefs.excluded_ingredients, policyNotes: ctx.policy.ai_rules,
      })));
      aiUsed = true;
    } catch (e) {
      console.error(e);
      aiError = "AI ideas aren't available right now, so these come from your plans and our meal ideas.";
    }
  }
  const { options, rejected } = rankCandidates(cands, { budget, context, slot, prefs, excludeNames: [meal.name] }, 5);
  const id = await withUser(userId, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into meal_replacements (user_id, original_daily_meal_id, context, options, status)
      select ${userId}, ${meal.id}, ${context}, ${tx.json(options as never)}, 'proposed'
      where exists (select 1 from daily_meals where id = ${meal.id})
      returning id`;
    return row?.id ?? null;
  });
  return { suggestion_id: id, meal_id: meal.id, context, budget, options, ai_used: aiUsed, notice: aiError, filtered_out: rejected.length };
}

// ---------------------------------------------------------------------------
// Natural-language food logging
// ---------------------------------------------------------------------------

export async function parseFood(userId: string, input: { text?: string | null; imageDataUrl?: string | null }) {
  const prefs = await withUser(userId, (tx) => getPrefs(tx, userId));
  let result: ParsedFood;
  let notice: string | null = null;
  if (features.ai()) {
    try {
      result = await parseFoodWithAI(input);
    } catch (e) {
      console.error(e);
      if (!input.text) throw new HttpError(502, "We couldn't read that photo. Try again, or describe what you ate.");
      result = parseFoodText(input.text);
      notice = "AI estimates aren't available right now, so these use typical reference values.";
    }
  } else {
    if (!input.text) throw new HttpError(422, "Reading food photos needs AI, which isn't configured yet. Describe what you ate instead.", "needs_ai");
    result = parseFoodText(input.text);
  }
  const check = checkMeal({ name: input.text ?? "", lines: result.items }, { allergens: prefs.allergens });
  return { ...result, notice, allergen_warnings: check.allergens };
}

// ---------------------------------------------------------------------------
// Plan generation and library
// ---------------------------------------------------------------------------

export function libraryEntries() {
  return LIBRARY.map((s) => ({ id: s.id, name: s.name, description: s.description, diet: s.diet, quick_only: s.quick_only }));
}

export async function generatePlanForUser(userId: string, opts: { style: string; mode: "standard" | "ai"; seed?: number }) {
  const style = libraryStyle(opts.style);
  if (!style) throw new HttpError(400, "Unknown plan style");
  const { prefs, targets, policy } = await withUser(userId, async (tx) => ({
    prefs: await getPrefs(tx, userId),
    targets: await getCurrentTargets(tx, userId, localToday(await getTimezone(tx, userId))),
    policy: await getPolicy(tx, userId),
  }));
  let plan: ExtractedPlan;
  let extractor = "generator";
  let gaps: string[] = [];
  if (opts.mode === "ai") {
    if (!features.ai()) throw new HttpError(422, "AI plan writing isn't configured yet. Use the standard generator instead.", "needs_ai");
    try {
      plan = await aiGeneratePlan({
        calories: targets.calories_kcal, protein_min: targets.protein_min_g, protein_max: targets.protein_max_g, style: `${style.name}: ${style.description}`,
        diet: style.diet, cuisines: prefs.preferred_cuisines, liked: prefs.liked_foods, allergens: prefs.allergens, excluded: prefs.excluded_ingredients,
        methods: prefs.cooking_methods, avoidMethods: prefs.avoid_cooking_methods, dislikedCuisines: prefs.disliked_cuisines,
        mustHave: prefs.must_have_foods, policyNotes: policy.ai_rules,
      });
      extractor = "claude-generator";
      plan = guardPlan(plan, prefs, targets.calories_kcal, gaps);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      console.error(e);
      throw new HttpError(502, "The AI couldn't write a plan right now. Try the standard generator.");
    }
  } else {
    const r = generatePlan(targets, prefs, { style, seed: opts.seed });
    plan = r.plan;
    gaps = r.gaps;
  }
  plan = extractedPlanSchema.parse({ ...plan, meals: plan.meals.map((m) => ({ ...m, scheduled_time: m.scheduled_time ?? prefs.meal_times[m.slot] ?? null })) });
  const validation = validatePlan(plan, targets);
  const id = await withUser(userId, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into meal_plan_imports (user_id, source, original_filename, extraction, validation, extractor, status)
      values (${userId}, 'generated', ${style.id}, ${tx.json(plan as never)}, ${tx.json(validation as never)}, ${extractor}, 'extracted')
      returning id`;
    return row.id;
  });
  return { id, plan, validation, extractor, unparsed: gaps };
}

/** Drop AI meals that hit an allergen, exclusion or avoided cooking method and fill the slot from the meal bank. */
export function guardPlan(plan: ExtractedPlan, prefs: UserPrefs, calories: number, notes: string[]): ExtractedPlan {
  let replaced = 0;
  const meals = plan.meals.map((m) => {
    const check = checkMeal({ name: m.name, lines: m.ingredients }, prefs);
    const avoid = prefs.avoid_cooking_methods ?? [];
    if (check.ok && !usesAnyMethod(`${m.name} ${m.instructions ?? ""}`, avoid)) return m;
    const slot = m.slot === "extra" ? "snack" : m.slot;
    const alt = MEAL_BANK.find((b) => b.slots.includes(slot) && checkMeal({ name: b.name, lines: buildLines(b) }, prefs).ok && !usesAnyMethod(mealText(b), avoid));
    replaced++;
    if (!alt) return null;
    const lines = buildLines(alt, fitFactor(alt, calories * SLOT_SHARE[slot]));
    return {
      ...m,
      name: alt.name,
      instructions: alt.instructions,
      ingredients: lines.map((l) => ({
        name: l.name, quantity: l.quantity, unit: l.unit, portion_text: l.portion_text ?? null, grams: l.grams ?? null, kcal: l.kcal, protein_g: l.protein_g,
        carbs_g: l.carbs_g, fat_g: l.fat_g, nutrition_source: l.nutrition_source, confidence: l.confidence, grocery_category: l.grocery_category ?? "other",
      })),
    };
  }).filter((m): m is ExtractedPlan["meals"][number] => m !== null);
  if (replaced) notes.push(`${replaced} AI meal${replaced > 1 ? "s" : ""} contained an allergen, excluded ingredient or cooking method you avoid and ${replaced > 1 ? "were" : "was"} swapped for a safe alternative.`);
  return { ...plan, meals };
}
