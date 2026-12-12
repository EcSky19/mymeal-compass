import "server-only";
import { withUser } from "../db/client";
import { HttpError } from "../api";
import { localToday } from "../dates";
import { applyAdjustment } from "../nutrition/adjust";
import {
  completeMeal, editPlannedMeal, logUnplanned, replaceMeal, rescheduleMeal, revertReplacement, scalePlannedMeal, skipMeal, undoMeal, voidLog,
} from "../nutrition/engine";
import { lowestConfidence } from "../logging/parse";
import type { DayAction } from "../validators";
import { applyToDay } from "./day";
import { getTimezone } from "./profile";

/** Runs one day action (from the API or a confirmed assistant proposal). */
export async function runDayAction(userId: string, date: string, a: DayAction) {
  if (a.action === "complete" || a.action === "log_unplanned") {
    const today = await withUser(userId, async (tx) => localToday(await getTimezone(tx, userId)));
    if (date > today) throw new HttpError(409, "You can log meals for today or earlier days. To plan ahead, move or replace the meal instead.", "future_day");
  }
  const raw = "meal_id" in a ? a.meal_id : null;
  const ids = [
    raw,
    a.action === "log_unplanned" ? a.replaces_meal_id : null,
    ...(a.action === "adjust_day" ? a.meal_ids : []),
  ].filter((x): x is string => Boolean(x));
  const day = await applyToDay(userId, date, (state, map, ctx) => {
    const id = raw ? map[raw] : "";
    switch (a.action) {
      case "complete":
        return completeMeal(state, id, a.consumption ?? []);
      case "undo":
        return undoMeal(state, id);
      case "skip":
        return skipMeal(state, id);
      case "reschedule":
        return rescheduleMeal(state, id, a.time);
      case "scale":
        return scalePlannedMeal(state, id, a.factor);
      case "edit":
        return editPlannedMeal(state, id, {
          name: a.name,
          instructions: a.instructions,
          lines: a.lines?.map((l) => ({ ...l, id: l.id ?? crypto.randomUUID() })),
        });
      case "replace":
        return replaceMeal(state, id, { name: a.name, instructions: a.instructions, lines: a.lines });
      case "revert_replace":
        return revertReplacement(state, id);
      case "log_unplanned": {
        const items = a.items?.map((i) => ({ ...i, grocery_category: i.grocery_category ?? "other" }));
        return logUnplanned(state, {
          description: a.description,
          kcal: a.kcal,
          protein_g: a.protein_g,
          carbs_g: a.carbs_g,
          fat_g: a.fat_g,
          replaces_meal_id: a.replaces_meal_id ? map[a.replaces_meal_id] : null,
          nutrition_source: items?.length ? (items.every((i) => i.nutrition_source === items[0].nutrition_source) ? items[0].nutrition_source : "calculated") : "user",
          confidence: items?.length ? lowestConfidence(items.map((i) => i.confidence)) : "medium",
          items,
        });
      }
      case "void_log":
        return voidLog(state, a.log_id);
      case "adjust_day":
        return applyAdjustment(state, ctx.targets, a.meal_ids.map((m) => map[m] ?? m), {
          calorie_floor_kcal: ctx.policy.calorie_floor_kcal,
          min_flex_factor: ctx.policy.min_flex_factor,
        });
    }
  }, ids);
  if (a.action === "replace" && a.suggestion_id) {
    // Record which offered option was chosen (best effort; the replacement itself is already saved).
    await withUser(userId, async (tx) => {
      const replacement = day.meals.find((m) => m.replaces_daily_meal_id && m.origin === "replacement" && m.name === a.name);
      await tx`
        update meal_replacements set status = 'accepted', decided_at = now(),
          chosen_option = (select o from jsonb_array_elements(options) o where o->>'id' = ${a.option_id ?? ""} limit 1),
          replacement_daily_meal_id = ${replacement?.id ?? null}
        where id = ${a.suggestion_id} and status = 'proposed'`;
    });
  }
  if (a.action === "replace" && a.source === "nearby" && a.nearby) {
    // Keep a record of the nearby choice for history (place name and source only, no location).
    const nearby = a.nearby;
    await withUser(userId, async (tx) => {
      const replacement = day.meals.find((m) => m.replaces_daily_meal_id === a.meal_id && m.origin === "replacement");
      const chosen = { id: a.option_id ?? null, name: a.name, place_name: nearby.place_name, basis: nearby.basis, source_url: nearby.source_url };
      await tx`
        insert into meal_replacements (user_id, original_daily_meal_id, replacement_daily_meal_id, context, options, chosen_option, explanation, status, decided_at)
        values (${userId}, ${a.meal_id}, ${replacement?.id ?? null}, ${nearby.context}, ${tx.json([chosen] as never)}, ${tx.json(chosen as never)},
          ${`Chosen in Find Food Near Me at ${nearby.place_name}`}, 'accepted', now())`;
    });
  }
  return day;
}
