import "server-only";
import type { Tx } from "../db/client";
import { withUser } from "../db/client";
import { addDays, isoDayOfWeek, localToday, planCoversDate, weekDates } from "../dates";
import { plannedTotals, summarizeDay, type DaySummary } from "../nutrition/calc";
import type { ConsumptionLog, DayMeal, DayState, TransitionResult } from "../nutrition/engine";
import { EngineError } from "../nutrition/engine";
import type { IngredientLine, Nutrients, Targets } from "../nutrition/types";
import { getCurrentTargets, getTimezone } from "./profile";
import { getPolicy } from "./safety";
import type { SuggestionPolicy } from "../nutrition/safety";

// ---------------------------------------------------------------------------
// Row mapping
// ---------------------------------------------------------------------------

interface PlanRow {
  id: string;
  plan_date: string;
  timezone: string;
  template_id: string | null;
  target_calories_kcal: number;
  target_protein_min_g: number;
  target_protein_max_g: number;
  is_customized: boolean;
}

const LINE_COLS = `id, name, quantity, unit, portion_text, grams, kcal, protein_g, carbs_g, fat_g, nutrition_source, confidence, grocery_category, position`;

function toLine(r: Record<string, unknown>): IngredientLine {
  return {
    id: r.id as string,
    name: r.name as string,
    quantity: r.quantity as number,
    unit: r.unit as string,
    portion_text: (r.portion_text as string) ?? null,
    grams: (r.grams as number) ?? null,
    kcal: r.kcal as number,
    protein_g: r.protein_g as number,
    carbs_g: (r.carbs_g as number) ?? null,
    fat_g: (r.fat_g as number) ?? null,
    nutrition_source: r.nutrition_source as IngredientLine["nutrition_source"],
    confidence: r.confidence as IngredientLine["confidence"],
    grocery_category: r.grocery_category as IngredientLine["grocery_category"],
    position: r.position as number,
  };
}

// ---------------------------------------------------------------------------
// Materialization: copy the active template into a frozen daily plan
// ---------------------------------------------------------------------------

async function findPlan(tx: Tx, userId: string, date: string): Promise<PlanRow | null> {
  const [row] = await tx<PlanRow[]>`
    select id, plan_date, timezone, template_id, target_calories_kcal, target_protein_min_g, target_protein_max_g, is_customized
    from daily_meal_plans where user_id = ${userId} and plan_date = ${date}`;
  return row ?? null;
}

export async function materializeDay(tx: Tx, userId: string, date: string): Promise<PlanRow> {
  const existing = await findPlan(tx, userId, date);
  if (existing) return existing;
  const tz = await getTimezone(tx, userId);
  const targets = await getCurrentTargets(tx, userId, date);
  const template = await templateForDate(tx, userId, date);
  const [plan] = await tx<PlanRow[]>`
    insert into daily_meal_plans (user_id, plan_date, timezone, template_id, target_calories_kcal, target_protein_min_g, target_protein_max_g)
    values (${userId}, ${date}, ${tz}, ${template?.id ?? null}, ${targets.calories_kcal}, ${targets.protein_min_g}, ${targets.protein_max_g})
    on conflict (user_id, plan_date) do nothing
    returning id, plan_date, timezone, template_id, target_calories_kcal, target_protein_min_g, target_protein_max_g, is_customized`;
  if (!plan) return (await findPlan(tx, userId, date))!; // created concurrently
  if (template) {
    const dow = isoDayOfWeek(date);
    const meals = await tx<{ id: string }[]>`
      insert into daily_meals (daily_plan_id, user_id, source_meal_id, origin, slot, position, name, scheduled_time, instructions, image_url)
      select ${plan.id}, ${userId}, m.id, 'template', m.slot, m.position, m.name, m.scheduled_time, m.instructions, m.image_url
      from meals m where m.template_id = ${template.id} and m.day_of_week = ${dow}
      returning id`;
    if (meals.length) {
      await tx`
        insert into daily_meal_ingredients (daily_meal_id, user_id, source_meal_ingredient_id, position, ingredient_id, food_item_id,
          name, quantity, unit, portion_text, grams, kcal, protein_g, carbs_g, fat_g, nutrition_source, confidence, grocery_category)
        select dm.id, ${userId}, mi.id, mi.position, mi.ingredient_id, mi.food_item_id, mi.name, mi.quantity, mi.unit, mi.portion_text,
          mi.grams, mi.kcal, mi.protein_g, mi.carbs_g, mi.fat_g, mi.nutrition_source, mi.confidence, mi.grocery_category
        from daily_meals dm join meal_ingredients mi on mi.meal_id = dm.source_meal_id
        where dm.daily_plan_id = ${plan.id}`;
    }
  }
  return plan;
}

interface ScheduledTemplate { id: string; starts_on: string; repeats_weekly: boolean }

/**
 * The meal plan in effect on a local date: the approved plan with the latest start date on or
 * before it. A plan that does not repeat covers only the 7 days from its start date.
 */
export async function templateForDate(tx: Tx, userId: string, date: string): Promise<{ id: string } | null> {
  const [t] = await tx<ScheduledTemplate[]>`
    select id, to_char(starts_on, 'YYYY-MM-DD') as starts_on, repeats_weekly from meal_plan_templates
    where user_id = ${userId} and status = 'approved' and starts_on is not null and starts_on <= ${date}
    order by starts_on desc, updated_at desc limit 1`;
  if (!t || !planCoversDate(t, date)) return null;
  return { id: t.id };
}

/**
 * Drop future (and today's) daily plans that the user has not touched so they pick up
 * a newly activated template. Days with any log or customization are kept.
 */
export async function refreshUntouchedDays(tx: Tx, userId: string, fromDate: string) {
  await tx`
    delete from daily_meal_plans p
    where p.user_id = ${userId} and p.plan_date >= ${fromDate} and not p.is_customized
      and not exists (select 1 from consumption_logs l where l.daily_plan_id = p.id)
      and not exists (select 1 from daily_meals dm where dm.daily_plan_id = p.id and dm.status <> 'planned')`;
}

// ---------------------------------------------------------------------------
// Loading state
// ---------------------------------------------------------------------------

export async function loadDayState(tx: Tx, planId: string): Promise<DayState> {
  const meals = await tx`
    select id, slot, position, name, to_char(scheduled_time, 'HH24:MI') as scheduled_time, instructions, image_url,
      status, origin, replaces_daily_meal_id
    from daily_meals where daily_plan_id = ${planId}
    order by array_position(array['breakfast','lunch','snack','dinner','extra']::meal_slot[], slot), position, created_at`;
  const ids = meals.map((m) => m.id as string);
  const lines = ids.length
    ? await tx.unsafe(
        `select daily_meal_id, ${LINE_COLS} from daily_meal_ingredients where daily_meal_id = any($1::uuid[]) order by position`,
        [ids],
      )
    : [];
  const adjustedIds = new Set(
    ids.length
      ? (await tx`select distinct daily_meal_id from meal_adjustments where daily_plan_id = ${planId} and action = 'adjust' and daily_meal_id is not null`).map((r) => r.daily_meal_id as string)
      : [],
  );
  const logs = await tx`
    select id, daily_meal_id, description, is_unplanned, kcal, protein_g, carbs_g, fat_g, revision,
      voided_at is not null as voided, nutrition_source, confidence
    from consumption_logs where daily_plan_id = ${planId} order by created_at`;
  const logIds = logs.map((l) => l.id as string);
  const items = logIds.length
    ? await tx`select log_id, daily_meal_ingredient_id, name, planned_quantity, consumed_quantity, unit, kcal, protein_g, carbs_g, fat_g
               from consumption_log_items where log_id = any(${logIds}::uuid[])`
    : [];
  return {
    meals: meals.map<DayMeal>((m) => ({
      id: m.id,
      slot: m.slot,
      position: m.position,
      name: m.name,
      scheduled_time: m.scheduled_time,
      instructions: m.instructions,
      image_url: m.image_url,
      status: m.status,
      origin: m.origin,
      replaces_daily_meal_id: m.replaces_daily_meal_id,
      lines: lines.filter((l) => l.daily_meal_id === m.id).map(toLine),
      ...(adjustedIds.has(m.id) ? { adjusted: true } : {}),
    })),
    logs: logs.map<ConsumptionLog>((l) => ({
      id: l.id,
      daily_meal_id: l.daily_meal_id,
      description: l.description,
      is_unplanned: l.is_unplanned,
      kcal: l.kcal,
      protein_g: l.protein_g,
      carbs_g: l.carbs_g,
      fat_g: l.fat_g,
      revision: l.revision,
      voided: l.voided,
      nutrition_source: l.nutrition_source,
      confidence: l.confidence,
      items: items
        .filter((i) => i.log_id === l.id)
        .map((i) => ({
          ingredient_id: i.daily_meal_ingredient_id,
          name: i.name,
          planned_quantity: i.planned_quantity,
          consumed_quantity: i.consumed_quantity,
          unit: i.unit,
          ratio: i.planned_quantity ? i.consumed_quantity / i.planned_quantity : 1,
          kcal: i.kcal,
          protein_g: i.protein_g,
          carbs_g: i.carbs_g,
          fat_g: i.fat_g,
        })),
    })),
  };
}

// ---------------------------------------------------------------------------
// Persisting engine changes
// ---------------------------------------------------------------------------

async function persist(tx: Tx, userId: string, plan: PlanRow, before: DayState, result: TransitionResult) {
  const { changes } = result;
  const beforeMeals = new Map(before.meals.map((m) => [m.id, m]));
  const beforeLogs = new Map(before.logs.map((l) => [l.id, l]));
  let customized = false;

  for (const meal of changes.meals) {
    const prev = beforeMeals.get(meal.id);
    if (!prev) {
      customized = true;
      await tx`
        insert into daily_meals (id, daily_plan_id, user_id, origin, replaces_daily_meal_id, slot, position, name, scheduled_time,
          instructions, image_url, status, status_changed_at)
        values (${meal.id}, ${plan.id}, ${userId}, ${meal.origin}, ${meal.replaces_daily_meal_id}, ${meal.slot}, ${meal.position},
          ${meal.name}, ${meal.scheduled_time}, ${meal.instructions ?? null}, ${meal.image_url ?? null}, ${meal.status}, now())`;
      await insertLines(tx, userId, meal.id, meal.lines);
      continue;
    }
    if (prev.name !== meal.name || prev.scheduled_time !== meal.scheduled_time || prev.instructions !== meal.instructions) customized = true;
    await tx`
      update daily_meals set name = ${meal.name}, scheduled_time = ${meal.scheduled_time}, instructions = ${meal.instructions ?? null},
        status = ${meal.status}, status_changed_at = case when status <> ${meal.status}::meal_status then now() else status_changed_at end
      where id = ${meal.id} and daily_plan_id = ${plan.id}`;
    if (prev.lines !== meal.lines) {
      customized = true;
      await tx`delete from daily_meal_ingredients where daily_meal_id = ${meal.id}`;
      await insertLines(tx, userId, meal.id, meal.lines);
    }
  }

  for (const id of changes.removedMealIds) {
    customized = true;
    await tx`delete from daily_meals where id = ${id} and daily_plan_id = ${plan.id}`;
  }

  for (const log of changes.logs) {
    const prev = beforeLogs.get(log.id);
    if (!prev) {
      await tx`
        insert into consumption_logs (id, user_id, daily_plan_id, daily_meal_id, log_date, timezone, description, kcal, protein_g,
          carbs_g, fat_g, nutrition_source, confidence, is_unplanned, revision)
        values (${log.id}, ${userId}, ${plan.id}, ${log.daily_meal_id}, ${plan.plan_date}, ${plan.timezone}, ${log.description},
          ${log.kcal}, ${log.protein_g}, ${log.carbs_g}, ${log.fat_g}, ${log.nutrition_source}, ${log.confidence}, ${log.is_unplanned}, ${log.revision})`;
    } else if (log.voided && !prev.voided) {
      await tx`update consumption_logs set voided_at = now(), void_reason = 'undo' where id = ${log.id}`;
      continue;
    } else {
      await tx`
        update consumption_logs set kcal = ${log.kcal}, protein_g = ${log.protein_g}, carbs_g = ${log.carbs_g}, fat_g = ${log.fat_g},
          revision = ${log.revision}, confidence = ${log.confidence}, consumed_at = now()
        where id = ${log.id}`;
      await tx`delete from consumption_log_items where log_id = ${log.id}`;
    }
    for (const item of log.items) {
      await tx`
        insert into consumption_log_items (log_id, user_id, daily_meal_ingredient_id, name, planned_quantity, consumed_quantity, unit,
          kcal, protein_g, carbs_g, fat_g)
        values (${log.id}, ${userId}, ${item.ingredient_id}, ${item.name}, ${item.planned_quantity}, ${item.consumed_quantity},
          ${item.unit}, ${item.kcal}, ${item.protein_g}, ${item.carbs_g}, ${item.fat_g})`;
    }
  }

  for (const a of changes.audit) {
    await tx`
      insert into meal_adjustments (user_id, daily_plan_id, daily_meal_id, action, before_state, after_state)
      values (${userId}, ${plan.id}, ${changes.removedMealIds.includes(a.daily_meal_id ?? "") ? null : a.daily_meal_id},
        ${a.action}, ${tx.json((a.before ?? null) as never)}, ${tx.json((a.after ?? null) as never)})`;
  }
  if (customized && !plan.is_customized) {
    await tx`update daily_meal_plans set is_customized = true where id = ${plan.id}`;
  }
}

export async function insertLines(tx: Tx, userId: string, mealId: string, lines: IngredientLine[]) {
  for (const [i, l] of lines.entries()) {
    await tx`
      insert into daily_meal_ingredients (id, daily_meal_id, user_id, position, name, quantity, unit, portion_text, grams, kcal, protein_g,
        carbs_g, fat_g, nutrition_source, confidence, grocery_category)
      values (${l.id ?? crypto.randomUUID()}, ${mealId}, ${userId}, ${l.position ?? i}, ${l.name}, ${l.quantity}, ${l.unit},
        ${l.portion_text ?? null}, ${l.grams ?? null}, ${l.kcal}, ${l.protein_g}, ${l.carbs_g}, ${l.fat_g}, ${l.nutrition_source},
        ${l.confidence}, ${l.grocery_category ?? "other"})`;
  }
}

/**
 * Future days are shown as a projection of the template, so the client may send a
 * template meal id. After materializing, map it to that day's copy.
 */
async function resolveMealId(tx: Tx, planId: string, id: string): Promise<string> {
  const [own] = await tx`select id from daily_meals where id = ${id} and daily_plan_id = ${planId}`;
  if (own) return id;
  const [copy] = await tx`select id from daily_meals where source_meal_id = ${id} and daily_plan_id = ${planId} and origin = 'template' limit 1`;
  return copy?.id ?? id;
}

export interface DayContext {
  targets: Targets;
  policy: SuggestionPolicy;
}

function planTargets(plan: PlanRow): Targets {
  return { calories_kcal: plan.target_calories_kcal, protein_min_g: plan.target_protein_min_g, protein_max_g: plan.target_protein_max_g };
}

/** The day's state and context without changing anything (for suggestions). */
export async function loadDayForSuggestions(tx: Tx, userId: string, date: string) {
  const dto = await buildDay(tx, userId, date);
  const state: DayState = { meals: dto.meals.map(({ planned: _p, log: _l, ...m }) => m), logs: [...dto.meals.map((m) => m.log).filter((l): l is ConsumptionLog => Boolean(l)), ...dto.unplanned] };
  return { dto, state, ctx: { targets: dto.targets, policy: await getPolicy(tx, userId) } as DayContext };
}

/** Load a day, apply an engine transition, persist the result. One transaction. */
export async function applyToDay(
  userId: string,
  date: string,
  fn: (state: DayState, ids: Record<string, string>, ctx: DayContext) => TransitionResult,
  mealIds: string[] = [],
) {
  return withUser(userId, async (tx) => {
    const plan = await materializeDay(tx, userId, date);
    await tx`select id from daily_meal_plans where id = ${plan.id} for update`; // serialize edits to one day
    const ids: Record<string, string> = {};
    for (const id of mealIds) ids[id] = await resolveMealId(tx, plan.id, id);
    const before = await loadDayState(tx, plan.id);
    const ctx: DayContext = { targets: planTargets(plan), policy: await getPolicy(tx, userId) };
    const result = fn(before, ids, ctx);
    await persist(tx, userId, plan, before, result);
    return buildDay(tx, userId, date);
  });
}

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

export interface DayMealDTO extends DayMeal {
  planned: Nutrients;
  log: ConsumptionLog | null;
}

export interface DayDTO {
  date: string;
  today: string;
  is_projection: boolean; // future day shown from the template, not yet materialized
  plan_id: string | null;
  template_id: string | null;
  targets: Targets;
  meals: DayMealDTO[];
  unplanned: ConsumptionLog[];
  summary: DaySummary;
}

function toDTO(date: string, today: string, plan: PlanRow | null, targets: Targets, state: DayState, projection: boolean): DayDTO {
  const active = state.logs.filter((l) => !l.voided);
  const meals = state.meals.map<DayMealDTO>((m) => ({
    ...m,
    planned: plannedTotals(m.lines),
    log: active.find((l) => l.daily_meal_id === m.id) ?? null,
  }));
  const unplanned = active.filter((l) => !l.daily_meal_id);
  return {
    date,
    today,
    is_projection: projection,
    plan_id: plan?.id ?? null,
    template_id: plan?.template_id ?? null,
    targets,
    meals,
    unplanned,
    summary: summarizeDay(
      meals.map((m) => ({ status: m.status, planned: m.planned, actual: m.log })),
      unplanned,
      targets,
    ),
  };
}

async function projectFromTemplate(tx: Tx, userId: string, date: string): Promise<{ templateId: string | null; state: DayState }> {
  const template = await templateForDate(tx, userId, date);
  if (!template) return { templateId: null, state: { meals: [], logs: [] } };
  const meals = await tx`
    select id, slot, position, name, to_char(scheduled_time, 'HH24:MI') as scheduled_time, instructions, image_url
    from meals where template_id = ${template.id} and day_of_week = ${isoDayOfWeek(date)}
    order by array_position(array['breakfast','lunch','snack','dinner','extra']::meal_slot[], slot), position`;
  const ids = meals.map((m) => m.id as string);
  const lines = ids.length
    ? await tx.unsafe(`select meal_id, ${LINE_COLS} from meal_ingredients where meal_id = any($1::uuid[]) order by position`, [ids])
    : [];
  return {
    templateId: template.id,
    state: {
      logs: [],
      meals: meals.map<DayMeal>((m) => ({
        id: m.id,
        slot: m.slot,
        position: m.position,
        name: m.name,
        scheduled_time: m.scheduled_time,
        instructions: m.instructions,
        image_url: m.image_url,
        status: "planned",
        origin: "template",
        replaces_daily_meal_id: null,
        lines: lines.filter((l) => l.meal_id === m.id).map(toLine),
      })),
    },
  };
}

/**
 * The day as the user should see it. Today is materialized on first view; future days
 * are projected from the template until changed; past days show what was recorded.
 */
export async function buildDay(tx: Tx, userId: string, date: string): Promise<DayDTO> {
  const tz = await getTimezone(tx, userId);
  const today = localToday(tz);
  let plan = await findPlan(tx, userId, date);
  if (!plan && date === today) plan = await materializeDay(tx, userId, date);
  if (plan) {
    const targets = {
      calories_kcal: plan.target_calories_kcal,
      protein_min_g: plan.target_protein_min_g,
      protein_max_g: plan.target_protein_max_g,
    };
    return toDTO(date, today, plan, targets, await loadDayState(tx, plan.id), false);
  }
  const targets = await getCurrentTargets(tx, userId, date);
  if (date < today) return toDTO(date, today, null, targets, { meals: [], logs: [] }, false);
  const { templateId, state } = await projectFromTemplate(tx, userId, date);
  const dto = toDTO(date, today, null, targets, state, true);
  dto.template_id = templateId;
  return dto;
}

export async function getDay(userId: string, date: string) {
  return withUser(userId, (tx) => buildDay(tx, userId, date));
}

export async function getWeek(userId: string, start: string) {
  return withUser(userId, async (tx) => {
    const days: DayDTO[] = [];
    for (const d of weekDates(start)) days.push(await buildDay(tx, userId, d));
    return { start, end: addDays(start, 6), days };
  });
}

/** Start tracking a past day that has no plan yet (copies the active template). */
export async function startPastDay(userId: string, date: string) {
  return withUser(userId, async (tx) => {
    await materializeDay(tx, userId, date);
    return buildDay(tx, userId, date);
  });
}

// ---------------------------------------------------------------------------
// Cross-day operations (weekly planner)
// ---------------------------------------------------------------------------

/** Move a planned meal to another day (and optionally another slot). */
export async function moveMeal(userId: string, fromDate: string, mealId: string, toDate: string, toSlot?: DayMeal["slot"]) {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    if (toDate < today) throw new EngineError("Meals can only be moved to today or a future day", "past_day");
    const from = await materializeDay(tx, userId, fromDate);
    const to = await materializeDay(tx, userId, toDate);
    mealId = await resolveMealId(tx, from.id, mealId);
    const [meal] = await tx`select id, status, slot from daily_meals where id = ${mealId} and daily_plan_id = ${from.id}`;
    if (!meal) throw new EngineError("Meal not found for this day", "not_found");
    if (meal.status !== "planned") throw new EngineError("Only planned meals can be moved. Undo it first.", "not_planned");
    const [{ max }] = await tx`select coalesce(max(position), -1) + 1 as max from daily_meals where daily_plan_id = ${to.id} and slot = ${toSlot ?? meal.slot}`;
    await tx`
      update daily_meals set daily_plan_id = ${to.id}, slot = ${toSlot ?? meal.slot}, position = ${max},
        origin = case when origin = 'template' then 'moved'::daily_meal_origin else origin end
      where id = ${mealId}`;
    await tx`update daily_meal_plans set is_customized = true where id in (${from.id}, ${to.id})`;
    await tx`
      insert into meal_adjustments (user_id, daily_plan_id, daily_meal_id, action, before_state, after_state)
      values (${userId}, ${to.id}, ${mealId}, 'move', ${tx.json({ date: fromDate, slot: meal.slot })}, ${tx.json({ date: toDate, slot: toSlot ?? meal.slot })})`;
    return { from: await buildDay(tx, userId, fromDate), to: await buildDay(tx, userId, toDate) };
  });
}

/** Swap two planned meals (same or different days): they exchange day, slot and time. */
export async function swapMeals(userId: string, a: { date: string; mealId: string }, b: { date: string; mealId: string }) {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    if (a.date < today || b.date < today) throw new EngineError("Past days cannot be rearranged", "past_day");
    const pa = await materializeDay(tx, userId, a.date);
    const pb = await materializeDay(tx, userId, b.date);
    a = { ...a, mealId: await resolveMealId(tx, pa.id, a.mealId) };
    b = { ...b, mealId: await resolveMealId(tx, pb.id, b.mealId) };
    const [ma] = await tx`select id, slot, position, scheduled_time, status from daily_meals where id = ${a.mealId} and daily_plan_id = ${pa.id}`;
    const [mb] = await tx`select id, slot, position, scheduled_time, status from daily_meals where id = ${b.mealId} and daily_plan_id = ${pb.id}`;
    if (!ma || !mb) throw new EngineError("Meal not found", "not_found");
    if (ma.status !== "planned" || mb.status !== "planned") throw new EngineError("Only planned meals can be swapped", "not_planned");
    await tx`update daily_meals set daily_plan_id = ${pb.id}, slot = ${mb.slot}, position = ${mb.position}, scheduled_time = ${mb.scheduled_time} where id = ${ma.id}`;
    await tx`update daily_meals set daily_plan_id = ${pa.id}, slot = ${ma.slot}, position = ${ma.position}, scheduled_time = ${ma.scheduled_time} where id = ${mb.id}`;
    await tx`update daily_meal_plans set is_customized = true where id in (${pa.id}, ${pb.id})`;
    await tx`
      insert into meal_adjustments (user_id, daily_plan_id, daily_meal_id, action, before_state, after_state)
      values (${userId}, ${pa.id}, ${ma.id}, 'swap', ${tx.json({ a, b })}, null)`;
    return { a: await buildDay(tx, userId, a.date), b: await buildDay(tx, userId, b.date) };
  });
}

/** Copy a meal (from any day, or a favorite snapshot) into a day as an extra planned meal. */
export async function addMealToDay(
  userId: string,
  date: string,
  meal: { name: string; slot: DayMeal["slot"]; scheduled_time: string | null; instructions?: string | null; lines: Omit<IngredientLine, "id">[] },
) {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    if (date < today) {
      const existing = await findPlan(tx, userId, date);
      if (!existing) throw new EngineError("Start tracking that day first", "no_plan");
    }
    const plan = await materializeDay(tx, userId, date);
    const [{ max }] = await tx`select coalesce(max(position), -1) + 1 as max from daily_meals where daily_plan_id = ${plan.id} and slot = ${meal.slot}`;
    const [row] = await tx`
      insert into daily_meals (daily_plan_id, user_id, origin, slot, position, name, scheduled_time, instructions)
      values (${plan.id}, ${userId}, 'manual', ${meal.slot}, ${max}, ${meal.name}, ${meal.scheduled_time}, ${meal.instructions ?? null})
      returning id`;
    await insertLines(tx, userId, row.id, meal.lines.map((l, i) => ({ ...l, id: crypto.randomUUID(), position: i })));
    await tx`update daily_meal_plans set is_customized = true where id = ${plan.id}`;
    await tx`
      insert into meal_adjustments (user_id, daily_plan_id, daily_meal_id, action, after_state)
      values (${userId}, ${plan.id}, ${row.id}, 'add', ${tx.json({ name: meal.name, slot: meal.slot })})`;
    return buildDay(tx, userId, date);
  });
}

/** Remove a planned meal that was added manually or moved (never a logged one). */
export async function removeMeal(userId: string, date: string, mealId: string) {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    const plan = (await findPlan(tx, userId, date)) ?? (date >= today ? await materializeDay(tx, userId, date) : null);
    if (!plan) throw new EngineError("Day not found", "not_found");
    mealId = await resolveMealId(tx, plan.id, mealId);
    const [meal] = await tx`select id, status, origin from daily_meals where id = ${mealId} and daily_plan_id = ${plan.id}`;
    if (!meal) throw new EngineError("Meal not found", "not_found");
    if (meal.status !== "planned") throw new EngineError("Only planned meals can be removed. Use Skip for planned meals you did not eat.", "not_planned");
    if (meal.origin === "replacement") throw new EngineError("Use Undo replacement instead", "replacement");
    await tx`
      insert into meal_adjustments (user_id, daily_plan_id, daily_meal_id, action, before_state)
      values (${userId}, ${plan.id}, null, 'remove', ${tx.json({ meal_id: mealId })})`;
    await tx`delete from daily_meals where id = ${mealId}`;
    await tx`update daily_meal_plans set is_customized = true where id = ${plan.id}`;
    return buildDay(tx, userId, date);
  });
}
