import "server-only";
import type { Tx } from "../db/client";
import { withUser } from "../db/client";
import { isValidDate, localToday } from "../dates";
import { computeSchedules } from "../schedule";
import type { ExtractedPlan } from "../import/schema";
import { plannedTotals, round1 } from "../nutrition/calc";
import { EngineError } from "../nutrition/engine";
import { refreshUntouchedDays } from "./day";
import { getTimezone } from "./profile";

export async function createTemplateFromPlan(
  tx: Tx,
  userId: string,
  plan: ExtractedPlan,
  opts: { activate: boolean; importId?: string | null; status?: "draft" | "approved"; schedule?: PlanSchedule },
) {
  const status = opts.status ?? "approved";
  const [template] = await tx<{ id: string }[]>`
    insert into meal_plan_templates (user_id, name, description, status, import_id, approved_at)
    values (${userId}, ${plan.name}, ${plan.description ?? null}, ${status}, ${opts.importId ?? null},
      ${status === "approved" ? new Date() : null})
    returning id`;
  for (const [mi, meal] of plan.meals.entries()) {
    const [row] = await tx<{ id: string }[]>`
      insert into meals (template_id, user_id, day_of_week, slot, position, name, scheduled_time, instructions, image_url,
        stated_kcal, stated_protein_g)
      values (${template.id}, ${userId}, ${meal.day_of_week}, ${meal.slot}, ${mi}, ${meal.name}, ${meal.scheduled_time ?? null},
        ${meal.instructions ?? null}, ${meal.image_url ?? null}, ${meal.stated_kcal ?? null}, ${meal.stated_protein_g ?? null})
      returning id`;
    for (const [ii, ing] of meal.ingredients.entries()) {
      await tx`
        insert into meal_ingredients (meal_id, user_id, position, name, quantity, unit, portion_text, grams, kcal, protein_g, carbs_g,
          fat_g, nutrition_source, confidence, grocery_category)
        values (${row.id}, ${userId}, ${ii}, ${ing.name}, ${ing.quantity}, ${ing.unit}, ${ing.portion_text ?? null},
          ${ing.grams ?? null}, ${ing.kcal}, ${ing.protein_g}, ${ing.carbs_g}, ${ing.fat_g}, ${ing.nutrition_source},
          ${ing.confidence}, ${ing.grocery_category})`;
    }
  }
  if (opts.importId) {
    await tx`update meal_plan_imports set status = 'approved', template_id = ${template.id} where id = ${opts.importId}`;
  }
  if (opts.activate) await activate(tx, userId, template.id, opts.schedule);
  return template.id;
}

export interface PlanSchedule {
  /** First local date the plan is used. Defaults to today. */
  starts_on?: string | null;
  /** Repeat the week indefinitely (default) or use it for 7 days only. */
  repeats_weekly?: boolean;
}

/**
 * Make a plan the user's plan from a start date. The plan that was in effect before keeps running
 * until the day before; any plan scheduled on or after this start date is unscheduled. Calling it
 * again on the active plan changes its start date or repeat setting.
 */
async function activate(tx: Tx, userId: string, templateId: string, schedule: PlanSchedule = {}) {
  const [t] = await tx`select id, status from meal_plan_templates where id = ${templateId} and user_id = ${userId}`;
  if (!t) throw new EngineError("Meal plan not found", "not_found");
  if (t.status === "draft") throw new EngineError("Approve this plan before activating it", "draft");
  const today = localToday(await getTimezone(tx, userId));
  const startsOn = schedule.starts_on || today;
  if (!isValidDate(startsOn)) throw new EngineError("Pick a valid start date", "invalid_date");
  if (startsOn < today) throw new EngineError("Pick today or a later date to start this plan", "past_date");
  const repeats = schedule.repeats_weekly ?? true;
  await tx`
    update meal_plan_templates set starts_on = null
    where user_id = ${userId} and id <> ${templateId} and starts_on >= ${startsOn}`;
  await tx`update meal_plan_templates set is_active = false where user_id = ${userId} and is_active and id <> ${templateId}`;
  await tx`
    update meal_plan_templates set is_active = true, status = 'approved', starts_on = ${startsOn}, repeats_weekly = ${repeats}
    where id = ${templateId}`;
  // From today, not the start date: days before a moved start date go back to the previous plan.
  await refreshUntouchedDays(tx, userId, today);
}

export async function activateTemplate(userId: string, templateId: string, schedule: PlanSchedule = {}) {
  return withUser(userId, (tx) => activate(tx, userId, templateId, schedule));
}

export async function listTemplates(userId: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx`
      select t.id, t.name, t.description, t.status, t.is_active, t.created_at, t.approved_at, t.duplicated_from,
        to_char(t.starts_on, 'YYYY-MM-DD') as starts_on, t.repeats_weekly,
        count(distinct m.id)::int as meal_count,
        coalesce(sum(mi.kcal), 0) as total_kcal, coalesce(sum(mi.protein_g), 0) as total_protein_g,
        count(distinct m.day_of_week)::int as day_count
      from meal_plan_templates t
      left join meals m on m.template_id = t.id
      left join meal_ingredients mi on mi.meal_id = m.id
      where t.user_id = ${userId} and t.status <> 'archived'
      group by t.id order by t.is_active desc, t.created_at desc`;
    const today = localToday(await getTimezone(tx, userId));
    const schedules = computeSchedules(rows as never, today);
    return rows.map((r) => ({
      ...r,
      schedule: schedules.get(r.id as string)!,
      avg_kcal: r.day_count ? round1(r.total_kcal / r.day_count) : 0,
      avg_protein_g: r.day_count ? round1(r.total_protein_g / r.day_count) : 0,
    }));
  });
}

export async function getTemplate(userId: string, templateId: string) {
  return withUser(userId, async (tx) => {
    const [t] = await tx`
      select id, name, description, status, is_active, created_at, approved_at, to_char(starts_on, 'YYYY-MM-DD') as starts_on, repeats_weekly
      from meal_plan_templates where id = ${templateId}`;
    if (!t) throw new EngineError("Meal plan not found", "not_found");
    const all = await tx<{ id: string; starts_on: string | null; repeats_weekly: boolean }[]>`
      select id, to_char(starts_on, 'YYYY-MM-DD') as starts_on, repeats_weekly from meal_plan_templates
      where user_id = ${userId} and status = 'approved'`;
    const schedule = computeSchedules(all, localToday(await getTimezone(tx, userId))).get(templateId)
      ?? { starts_on: null, ends_on: null, repeats_weekly: t.repeats_weekly, state: "unscheduled" as const };
    const meals = await tx`
      select id, day_of_week, slot, position, name, to_char(scheduled_time, 'HH24:MI') as scheduled_time, instructions, image_url,
        stated_kcal, stated_protein_g
      from meals where template_id = ${templateId}
      order by day_of_week, array_position(array['breakfast','lunch','snack','dinner','extra']::meal_slot[], slot), position`;
    const lines = await tx`
      select mi.* from meal_ingredients mi join meals m on m.id = mi.meal_id where m.template_id = ${templateId} order by mi.position`;
    return {
      ...t,
      schedule,
      meals: meals.map((m) => {
        const ls = lines.filter((l) => l.meal_id === m.id);
        return { ...m, lines: ls, planned: plannedTotals(ls as never) };
      }),
    };
  });
}

export async function duplicateTemplate(userId: string, templateId: string, name?: string) {
  return withUser(userId, async (tx) => {
    const [t] = await tx`select id, name, description from meal_plan_templates where id = ${templateId}`;
    if (!t) throw new EngineError("Meal plan not found", "not_found");
    const [copy] = await tx`
      insert into meal_plan_templates (user_id, name, description, status, duplicated_from, approved_at)
      values (${userId}, ${name?.trim() || `${t.name} (copy)`}, ${t.description}, 'approved', ${t.id}, now()) returning id`;
    const meals = await tx`select * from meals where template_id = ${templateId}`;
    for (const m of meals) {
      const [nm] = await tx`
        insert into meals (template_id, user_id, day_of_week, slot, position, name, scheduled_time, instructions, image_url, stated_kcal, stated_protein_g)
        values (${copy.id}, ${userId}, ${m.day_of_week}, ${m.slot}, ${m.position}, ${m.name}, ${m.scheduled_time}, ${m.instructions},
          ${m.image_url}, ${m.stated_kcal}, ${m.stated_protein_g}) returning id`;
      await tx`
        insert into meal_ingredients (meal_id, user_id, position, ingredient_id, food_item_id, name, quantity, unit, portion_text, grams,
          kcal, protein_g, carbs_g, fat_g, nutrition_source, confidence, grocery_category, notes)
        select ${nm.id}, ${userId}, position, ingredient_id, food_item_id, name, quantity, unit, portion_text, grams, kcal, protein_g,
          carbs_g, fat_g, nutrition_source, confidence, grocery_category, notes
        from meal_ingredients where meal_id = ${m.id}`;
    }
    return copy.id as string;
  });
}

export async function renameTemplate(userId: string, templateId: string, name: string, description: string | null) {
  return withUser(userId, async (tx) => {
    const r = await tx`update meal_plan_templates set name = ${name}, description = ${description} where id = ${templateId} returning id`;
    if (!r.length) throw new EngineError("Meal plan not found", "not_found");
  });
}

/** Archive (soft delete). Historical days keep their snapshots. */
export async function archiveTemplate(userId: string, templateId: string) {
  return withUser(userId, async (tx) => {
    const [t] = await tx`select is_active, starts_on from meal_plan_templates where id = ${templateId}`;
    if (!t) throw new EngineError("Meal plan not found", "not_found");
    if (t.is_active) throw new EngineError("Activate another plan before archiving this one", "active");
    const today = localToday(await getTimezone(tx, userId));
    const rows = await tx<{ id: string; starts_on: string | null; repeats_weekly: boolean }[]>`
      select id, to_char(starts_on, 'YYYY-MM-DD') as starts_on, repeats_weekly from meal_plan_templates
      where user_id = ${userId} and status = 'approved'`;
    const state = computeSchedules(rows, today).get(templateId)?.state;
    if (state === "current" || state === "upcoming") throw new EngineError("This plan is still scheduled. Activate another plan before archiving it", "active");
    await tx`update meal_plan_templates set status = 'archived' where id = ${templateId}`;
  });
}

export interface TemplateMealEdit {
  name: string;
  scheduled_time: string | null;
  instructions: string | null;
  lines: {
    name: string; quantity: number; unit: string; portion_text?: string | null; grams?: number | null; kcal: number; protein_g: number;
    carbs_g: number | null; fat_g: number | null; nutrition_source: string; confidence: string; grocery_category: string;
  }[];
}

/**
 * Edit a meal in the weekly template. Already-materialized days keep their snapshot;
 * untouched future days are refreshed so they reflect the new template.
 */
export async function updateTemplateMeal(userId: string, mealId: string, edit: TemplateMealEdit) {
  return withUser(userId, async (tx) => {
    const [m] = await tx`select id, template_id from meals where id = ${mealId}`;
    if (!m) throw new EngineError("Meal not found", "not_found");
    await tx`update meals set name = ${edit.name}, scheduled_time = ${edit.scheduled_time}, instructions = ${edit.instructions},
      stated_kcal = null, stated_protein_g = null where id = ${mealId}`;
    await tx`delete from meal_ingredients where meal_id = ${mealId}`;
    for (const [i, l] of edit.lines.entries()) {
      await tx`
        insert into meal_ingredients (meal_id, user_id, position, name, quantity, unit, portion_text, grams, kcal, protein_g, carbs_g, fat_g,
          nutrition_source, confidence, grocery_category)
        values (${mealId}, ${userId}, ${i}, ${l.name}, ${l.quantity}, ${l.unit}, ${l.portion_text ?? null}, ${l.grams ?? null}, ${l.kcal},
          ${l.protein_g}, ${l.carbs_g}, ${l.fat_g}, ${l.nutrition_source}, ${l.confidence}, ${l.grocery_category})`;
    }
    const [t] = await tx`select is_active from meal_plan_templates where id = ${m.template_id}`;
    if (t?.is_active) {
      const today = localToday(await getTimezone(tx, userId));
      // Today is refreshed only if nothing on it has been logged or changed.
      await refreshUntouchedDays(tx, userId, today);
    }
  });
}
