import { body, HttpError, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { localToday } from "@/lib/dates";
import { getTimezone } from "@/lib/services/profile";
import {
  completeMeal, editPlannedMeal, logUnplanned, replaceMeal, rescheduleMeal, revertReplacement, scalePlannedMeal, skipMeal, undoMeal, voidLog,
} from "@/lib/nutrition/engine";
import { applyToDay } from "@/lib/services/day";
import { dateParam, dayAction } from "@/lib/validators";

export const POST = route<{ date: string }>(async ({ user, req, params }) => {
  const date = dateParam(params.date);
  const a = await body(req, dayAction);
  if (a.action === "complete" || a.action === "log_unplanned") {
    const today = await withUser(user.id, async (tx) => localToday(await getTimezone(tx, user.id)));
    if (date > today) throw new HttpError(409, "You can log meals for today or earlier days. To plan ahead, move or replace the meal instead.", "future_day");
  }
  const raw = "meal_id" in a ? a.meal_id : null;
  const ids = [raw, a.action === "log_unplanned" ? a.replaces_meal_id : null].filter((x): x is string => Boolean(x));
  return applyToDay(user.id, date, (state, map) => {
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
      case "log_unplanned":
        return logUnplanned(state, {
          description: a.description,
          kcal: a.kcal,
          protein_g: a.protein_g,
          carbs_g: a.carbs_g,
          fat_g: a.fat_g,
          replaces_meal_id: a.replaces_meal_id ? map[a.replaces_meal_id] : null,
          nutrition_source: "user",
          confidence: "medium",
        });
      case "void_log":
        return voidLog(state, a.log_id);
    }
  }, ids);
});
