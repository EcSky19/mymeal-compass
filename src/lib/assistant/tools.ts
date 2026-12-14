import "server-only";
import { z } from "zod";
import { withUser } from "../db/client";
import { weekStart } from "../dates";
import { ALLERGENS, isAllergenId } from "../nutrition/allergens";
import { dayAction, type DayAction } from "../validators";
import { getDay, getWeek } from "../services/day";
import { getAdjustment, getPrefs, parseFood, suggestReplacements } from "../services/suggestions";
import { getPolicy } from "../services/safety";
import type { ReplacementOption } from "../suggest/replacements";

/** A change the assistant proposes. Nothing is applied until the user confirms it. */
export interface PendingAction {
  id: string;
  date: string;
  summary: string;
  action: DayAction;
  status: "pending" | "done" | "dismissed" | "failed";
  error?: string | null;
}

export const pendingActionSchema = z.object({
  id: z.string(),
  date: z.string(),
  summary: z.string(),
  action: dayAction,
  status: z.enum(["pending", "done", "dismissed", "failed"]),
  error: z.string().nullable().optional(),
});

export interface ToolContext {
  userId: string;
  today: string;
  /** Replacement options seen in this run, so a proposal can refer to them by id. */
  options: Map<string, { option: ReplacementOption; meal_id: string; date: string; suggestion_id: string | null }>;
  pending: PendingAction[];
}

type Json = Record<string, unknown>;

const nullableString = { type: ["string", "null"] } as const;
const dateParam = { type: ["string", "null"], description: "YYYY-MM-DD; null for today" } as const;

/** Assistant tools (JSON schema: every property required, nullable for optional). */
export const TOOL_DEFS = [
  {
    type: "function" as const,
    name: "get_day",
    description: "The user's targets, what they've eaten, what's left and each meal (id, slot, name, status, planned kcal/protein) for one day.",
    parameters: { type: "object", properties: { date: dateParam }, required: ["date"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "get_week",
    description: "Planned vs eaten calories and protein for each day of the current week, and how many planned meals were eaten, replaced or skipped.",
    parameters: { type: "object", properties: { date: dateParam }, required: ["date"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "get_preferences",
    description: "Cuisines, liked foods, never-suggest list, allergies and safety rules to follow.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "estimate_food",
    description: "Estimate calories and protein for a plain-language food description. Use before proposing to log food.",
    parameters: { type: "object", properties: { description: { type: "string" } }, required: ["description"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "suggest_adjustment",
    description: "Deterministic proposal of smaller portions for the meals still ahead so the day stays near target.",
    parameters: { type: "object", properties: { date: dateParam }, required: ["date"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "suggest_replacements",
    description: "At least three replacement options for one planned meal, checked against allergies and re-totalled by code.",
    parameters: {
      type: "object",
      properties: {
        date: dateParam,
        meal_id: { type: "string" },
        context: { type: "string", enum: ["home", "work", "traveling", "restaurant", "grocery", "takeout"] },
        note: nullableString,
      },
      required: ["date", "meal_id", "context", "note"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_log_food",
    description: "Propose logging food the user ate. Use the items from estimate_food. The user must confirm before it's saved.",
    parameters: {
      type: "object",
      properties: {
        date: dateParam,
        description: { type: "string" },
        replaces_meal_id: { type: ["string", "null"], description: "a planned meal it was eaten instead of, or null if in addition" },
      },
      required: ["date", "description", "replaces_meal_id"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_replacement",
    description: "Propose replacing a planned meal with one of the options from suggest_replacements (by option id). The user must confirm.",
    parameters: { type: "object", properties: { option_id: { type: "string" } }, required: ["option_id"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_adjustment",
    description: "Propose applying the suggest_adjustment changes to the given meals. The user must confirm.",
    parameters: { type: "object", properties: { date: dateParam, meal_ids: { type: "array", items: { type: "string" } } }, required: ["date", "meal_ids"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_meal_status",
    description: "Propose marking a planned meal as eaten in full, or undoing a log. Never propose skipping a meal unless the user explicitly asks to skip it.",
    parameters: {
      type: "object",
      properties: { date: dateParam, meal_id: { type: "string" }, status: { type: "string", enum: ["eaten", "undo", "skip"] } },
      required: ["date", "meal_id", "status"],
      additionalProperties: false,
    },
    strict: true,
  },
];

const r = (n: number) => Math.round(n);

export async function daySnapshot(userId: string, date: string) {
  const d = await getDay(userId, date);
  return {
    date: d.date,
    is_today: d.date === d.today,
    targets: d.targets,
    eaten: { kcal: r(d.summary.consumed.kcal), protein_g: r(d.summary.consumed.protein_g) },
    remaining_kcal: r(d.summary.remaining_kcal),
    over_kcal: r(d.summary.over_kcal),
    protein_to_minimum_g: r(d.summary.protein_remaining_min_g),
    meals: d.meals.filter((m) => m.status !== "replaced").map((m) => ({
      id: m.id, slot: m.slot, time: m.scheduled_time, name: m.name, status: m.status,
      planned: { kcal: r(m.planned.kcal), protein_g: r(m.planned.protein_g) },
      eaten: m.log ? { kcal: r(m.log.kcal), protein_g: r(m.log.protein_g) } : null,
    })),
    unplanned: d.unplanned.map((u) => ({ description: u.description, kcal: r(u.kcal), protein_g: r(u.protein_g) })),
  };
}

export async function weekSnapshot(userId: string, date: string) {
  const w = await getWeek(userId, weekStart(date));
  const days = w.days.filter((d) => d.date <= d.today);
  const meals = days.flatMap((d) => d.meals);
  const active = meals.filter((m) => m.status !== "replaced");
  return {
    days: w.days.map((d) => ({ date: d.date, planned_kcal: r(d.summary.planned.kcal), eaten_kcal: r(d.summary.consumed.kcal), eaten_protein_g: r(d.summary.consumed.protein_g), target_kcal: d.targets.calories_kcal, future: d.date > d.today })),
    meals_planned_so_far: active.length,
    meals_eaten: active.filter((m) => ["completed", "partial", "modified"].includes(m.status)).length,
    meals_skipped: active.filter((m) => m.status === "skipped").length,
    meals_replaced: meals.filter((m) => m.status === "replaced").length,
    unplanned_items: days.reduce((a, d) => a + d.unplanned.length, 0),
  };
}

let seq = 0;
const pid = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

export async function runTool(ctx: ToolContext, name: string, args: Json): Promise<unknown> {
  const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : ctx.today;
  switch (name) {
    case "get_day":
      return daySnapshot(ctx.userId, date);
    case "get_week":
      return weekSnapshot(ctx.userId, date);
    case "get_preferences": {
      const { prefs, policy } = await withUser(ctx.userId, async (tx) => ({ prefs: await getPrefs(tx, ctx.userId), policy: await getPolicy(tx, ctx.userId) }));
      return {
        cuisines: prefs.preferred_cuisines,
        liked_foods: prefs.liked_foods.slice(0, 40),
        never_suggest: prefs.excluded_ingredients,
        allergies: prefs.allergens.filter(isAllergenId).map((a) => ALLERGENS[a].label),
        cooking_methods: prefs.cooking_methods,
        avoid_cooking_methods: prefs.avoid_cooking_methods,
        disliked_cuisines: prefs.disliked_cuisines,
        must_have_foods: prefs.must_have_foods,
        rules: policy.ai_rules,
      };
    }
    case "estimate_food": {
      const p = await parseFood(ctx.userId, { text: String(args.description ?? "").slice(0, 1000) });
      return { items: p.items.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, kcal: i.kcal, protein_g: i.protein_g, confidence: i.confidence, assumption: i.assumption })), total: p.totals, complete: p.complete, question: p.question, allergen_warnings: p.allergen_warnings.map((w) => w.label) };
    }
    case "suggest_adjustment": {
      const a = await getAdjustment(ctx.userId, date);
      return {
        status: a.proposal.status,
        target_kcal: a.proposal.target_kcal,
        projected_kcal_as_planned: r(a.proposal.projected_before.kcal),
        projected_kcal_with_changes: r(a.proposal.projected_after.kcal),
        meals: a.proposal.meals.map((m) => ({ meal_id: m.meal_id, name: m.name, kcal_before: r(m.before.kcal), kcal_after: r(m.after.kcal), changes: m.changes.map((c) => `${c.name}: ${c.from_quantity} → ${c.to_quantity} ${c.unit}`) })),
        messages: a.proposal.messages,
      };
    }
    case "suggest_replacements": {
      const context = String(args.context ?? "home") as Parameters<typeof suggestReplacements>[3];
      const s = await suggestReplacements(ctx.userId, date, String(args.meal_id), context, typeof args.note === "string" ? args.note : null);
      for (const o of s.options) ctx.options.set(o.id, { option: o, meal_id: s.meal_id, date, suggestion_id: s.suggestion_id });
      return { budget: s.budget, options: s.options.map((o) => ({ option_id: o.id, name: o.name, kcal: r(o.totals.kcal), protein_g: r(o.totals.protein_g), where: o.where, fit: o.fit, source: o.source, confidence: o.confidence })) };
    }
    case "propose_log_food": {
      const description = String(args.description ?? "").trim().slice(0, 500);
      const p = await parseFood(ctx.userId, { text: description });
      if (!p.complete) return { error: "Some items have no estimate. Ask the user for calories and protein, or a clearer description.", items: p.items.map((i) => i.name) };
      const items = p.items.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, portion_text: null, grams: i.grams, kcal: i.kcal!, protein_g: i.protein_g!, carbs_g: i.carbs_g, fat_g: i.fat_g, nutrition_source: i.nutrition_source, confidence: i.confidence, grocery_category: i.grocery_category }));
      const replaces = typeof args.replaces_meal_id === "string" ? args.replaces_meal_id : null;
      return propose(ctx, date, `Log “${description}” (about ${r(p.totals.kcal)} kcal, ${r(p.totals.protein_g)} g protein)${replaces ? " instead of a planned meal" : ""}`, {
        action: "log_unplanned", description, kcal: p.totals.kcal, protein_g: p.totals.protein_g, carbs_g: null, fat_g: null, replaces_meal_id: replaces, items,
      });
    }
    case "propose_replacement": {
      const o = ctx.options.get(String(args.option_id));
      if (!o) return { error: "Unknown option id. Call suggest_replacements first." };
      return propose(ctx, o.date, `Replace the planned meal with ${o.option.name} (about ${r(o.option.totals.kcal)} kcal, ${r(o.option.totals.protein_g)} g protein)`, {
        action: "replace", meal_id: o.meal_id, source: "suggestion", name: o.option.name.slice(0, 200),
        instructions: [o.option.where, o.option.instructions].filter(Boolean).join("\n") || null,
        lines: o.option.lines.map((l) => ({ ...l, portion_text: l.portion_text ?? null, grams: l.grams ?? null, grocery_category: l.grocery_category ?? "other" })),
        suggestion_id: o.suggestion_id ?? undefined, option_id: o.option.id,
      });
    }
    case "propose_adjustment": {
      const ids = Array.isArray(args.meal_ids) ? args.meal_ids.map(String).slice(0, 12) : [];
      const a = await getAdjustment(ctx.userId, date);
      const chosen = a.proposal.meals.filter((m) => ids.includes(m.meal_id));
      if (chosen.length === 0) return { error: "None of those meals have a proposed change. Call suggest_adjustment first." };
      const saved = chosen.reduce((s, m) => s + m.before.kcal - m.after.kcal, 0);
      return propose(ctx, date, `Use slightly smaller portions for ${chosen.map((m) => m.name).join(" and ")} (about ${r(saved)} kcal less)`, { action: "adjust_day", meal_ids: chosen.map((m) => m.meal_id) });
    }
    case "propose_meal_status": {
      const status = String(args.status);
      const mealId = String(args.meal_id);
      const day = await daySnapshot(ctx.userId, date);
      const meal = day.meals.find((m) => m.id === mealId);
      if (!meal) return { error: "Meal not found on that day." };
      const action: DayAction = status === "eaten" ? { action: "complete", meal_id: mealId } : status === "skip" ? { action: "skip", meal_id: mealId } : { action: "undo", meal_id: mealId };
      const verb = status === "eaten" ? "Mark as eaten" : status === "skip" ? "Skip" : "Undo the log for";
      return propose(ctx, date, `${verb} ${meal.name}`, action);
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

function propose(ctx: ToolContext, date: string, summary: string, action: unknown) {
  const parsed = dayAction.safeParse(action);
  if (!parsed.success) return { error: "That change isn't valid.", issues: parsed.error.issues.slice(0, 3).map((i) => i.message) };
  const p: PendingAction = { id: pid(), date, summary, action: parsed.data, status: "pending" };
  ctx.pending.push(p);
  return { proposed: true, summary, note: "Shown to the user with Confirm / No thanks buttons. Don't say it's done." };
}
