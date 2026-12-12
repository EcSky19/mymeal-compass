import "server-only";
import type OpenAI from "openai";
import type { Tx } from "../db/client";
import { withUser } from "../db/client";
import { env, features } from "../env";
import { HttpError } from "../api";
import { addDays, localToday, weekStart } from "../dates";
import { openai } from "../ai/openai";
import {
  activitySeries, bucketSize, nutritionSeries, rangeStart, rollingWeights, summarize, weeklyWeightChanges, weightSummary,
  type ActivityPoint, type BodyPoint, type DayStats, type Range, type WeightPoint,
} from "../progress/analytics";
import { buildMetrics, buildObservations, fallbackNarrative, type ReportContent } from "../progress/report";
import { getTimezone } from "./profile";
import { getPolicy } from "./safety";

const n = (v: unknown) => (v == null ? 0 : Number(v));
const nn = (v: unknown) => (v == null ? null : Number(v));

/** Per-day planned vs actual numbers for days that were tracked (materialized). */
export async function dayStats(tx: Tx, from: string, to: string): Promise<DayStats[]> {
  const rows = await tx`
    select p.plan_date::text as date, p.target_calories_kcal, p.target_protein_min_g, p.target_protein_max_g,
      coalesce((select sum(i.kcal) from daily_meals m join daily_meal_ingredients i on i.daily_meal_id = m.id
        where m.daily_plan_id = p.id and m.status <> 'replaced' and m.origin <> 'unplanned'), 0) as planned_kcal,
      coalesce((select sum(i.protein_g) from daily_meals m join daily_meal_ingredients i on i.daily_meal_id = m.id
        where m.daily_plan_id = p.id and m.status <> 'replaced' and m.origin <> 'unplanned'), 0) as planned_protein_g,
      coalesce((select sum(kcal) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null), 0) as eaten_kcal,
      coalesce((select sum(protein_g) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null), 0) as eaten_protein_g,
      (select count(*) from daily_meals m where m.daily_plan_id = p.id and m.origin in ('template', 'moved', 'manual')) as meals_planned,
      (select count(*) from daily_meals m where m.daily_plan_id = p.id and m.origin in ('template', 'moved', 'manual') and m.status in ('completed', 'partial', 'modified')) as meals_followed,
      (select count(*) from daily_meals m where m.daily_plan_id = p.id and m.status = 'replaced') as meals_replaced,
      (select count(*) from daily_meals m where m.daily_plan_id = p.id and m.status = 'skipped') as meals_skipped,
      (select count(*) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null and c.is_unplanned) as unplanned,
      (select count(*) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null) as logs
    from daily_meal_plans p
    where p.plan_date between ${from} and ${to}
    order by p.plan_date`;
  return rows.map((r) => ({
    date: r.date, target_kcal: n(r.target_calories_kcal), target_protein_min_g: n(r.target_protein_min_g), target_protein_max_g: n(r.target_protein_max_g),
    planned_kcal: n(r.planned_kcal), planned_protein_g: n(r.planned_protein_g), eaten_kcal: n(r.eaten_kcal), eaten_protein_g: n(r.eaten_protein_g),
    meals_planned: n(r.meals_planned), meals_followed: n(r.meals_followed), meals_replaced: n(r.meals_replaced), meals_skipped: n(r.meals_skipped),
    unplanned: n(r.unplanned), logs: n(r.logs),
  }));
}

async function weights(tx: Tx, to: string): Promise<WeightPoint[]> {
  const rows = await tx`select measured_on::text as date, weight_kg from weight_measurements where measured_on <= ${to} order by measured_on, measured_at`;
  return rows.map((r) => ({ date: r.date, kg: Number(r.weight_kg) }));
}

async function profileWeights(tx: Tx, userId: string) {
  const [p] = await tx`select starting_weight_kg, goal_weight_kg from profiles where id = ${userId}`;
  return { start: nn(p?.starting_weight_kg), goal: nn(p?.goal_weight_kg) };
}

export async function getAnalytics(userId: string, range: Range) {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    const from = rangeStart(today, range);
    const size = bucketSize(range);
    const [days, ws, prof, act, body] = await Promise.all([
      dayStats(tx, from, today),
      weights(tx, today),
      profileWeights(tx, userId),
      tx`select log_date::text as date, steps, exercise_minutes, water_ml, sleep_hours from activity_logs where log_date between ${from} and ${today} order by log_date`,
      tx`select measured_on::text as date, waist_cm, body_fat_pct from body_measurements where measured_on between ${from} and ${today} order by measured_on`,
    ]);
    const rolling = rollingWeights(ws).filter((w) => w.date >= from);
    const activity: ActivityPoint[] = act.map((a) => ({ date: a.date, steps: nn(a.steps), exercise_minutes: nn(a.exercise_minutes), water_ml: nn(a.water_ml), sleep_hours: nn(a.sleep_hours) }));
    const bodyPts: BodyPoint[] = body.map((b) => ({ date: b.date, waist_cm: nn(b.waist_cm), body_fat_pct: nn(b.body_fat_pct) }));
    return {
      range, from, to: today, bucket: size,
      weight: { series: rolling, weekly: weeklyWeightChanges(ws.filter((w) => w.date >= addDays(from, -7))), summary: weightSummary(ws, from, prof.start, prof.goal), goal_kg: prof.goal },
      nutrition: { summary: summarize(days), series: nutritionSeries(days, size) },
      activity: activitySeries(activity, size),
      body: bodyPts,
    };
  });
}

// ---------------------------------------------------------------------------
// Daily check-in: activity, body measurements
// ---------------------------------------------------------------------------

export interface CheckIn {
  date: string;
  steps?: number | null;
  exercise_minutes?: number | null;
  exercise_description?: string | null;
  water_ml?: number | null;
  sleep_hours?: number | null;
  notes?: string | null;
  waist_cm?: number | null;
  body_fat_pct?: number | null;
}

const has = (c: CheckIn, k: keyof CheckIn) => c[k] !== undefined;

export async function saveCheckIn(userId: string, c: CheckIn, source: "manual" | "apple_health" = "manual") {
  return withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    if (c.date > today) throw new HttpError(400, "That date is in the future");
    const actKeys = ["steps", "exercise_minutes", "exercise_description", "water_ml", "sleep_hours", "notes"] as const;
    if (actKeys.some((k) => has(c, k))) {
      const [cur] = await tx`select * from activity_logs where log_date = ${c.date}`;
      const v = (k: (typeof actKeys)[number]) => (has(c, k) ? (c[k] ?? null) : (cur?.[k] ?? null));
      await tx`
        insert into activity_logs (user_id, log_date, steps, exercise_minutes, exercise_description, water_ml, sleep_hours, notes, source)
        values (${userId}, ${c.date}, ${v("steps")}, ${v("exercise_minutes")}, ${v("exercise_description")}, ${v("water_ml")}, ${v("sleep_hours")}, ${v("notes")}, ${source})
        on conflict (user_id, log_date) do update set steps = excluded.steps, exercise_minutes = excluded.exercise_minutes,
          exercise_description = excluded.exercise_description, water_ml = excluded.water_ml, sleep_hours = excluded.sleep_hours,
          notes = excluded.notes, source = case when activity_logs.source = excluded.source then excluded.source else 'manual' end`;
    }
    if (has(c, "waist_cm") || has(c, "body_fat_pct")) {
      const [cur] = await tx`select waist_cm, body_fat_pct from body_measurements where measured_on = ${c.date}`;
      const waist = has(c, "waist_cm") ? (c.waist_cm ?? null) : nn(cur?.waist_cm);
      const fat = has(c, "body_fat_pct") ? (c.body_fat_pct ?? null) : nn(cur?.body_fat_pct);
      await tx`
        insert into body_measurements (user_id, measured_on, waist_cm, body_fat_pct, source)
        values (${userId}, ${c.date}, ${waist}, ${fat}, ${source})
        on conflict (user_id, measured_on) do update set waist_cm = excluded.waist_cm, body_fat_pct = excluded.body_fat_pct`;
    }
    return getCheckIn(tx, c.date);
  });
}

export async function getCheckIn(tx: Tx, date: string) {
  const [a] = await tx`select steps, exercise_minutes, exercise_description, water_ml, sleep_hours, notes, source from activity_logs where log_date = ${date}`;
  const [b] = await tx`select waist_cm, body_fat_pct, photo_path is not null as has_photo, source from body_measurements where measured_on = ${date}`;
  return {
    date,
    steps: nn(a?.steps), exercise_minutes: nn(a?.exercise_minutes), exercise_description: a?.exercise_description ?? null,
    water_ml: nn(a?.water_ml), sleep_hours: nn(a?.sleep_hours), notes: a?.notes ?? null,
    waist_cm: nn(b?.waist_cm), body_fat_pct: nn(b?.body_fat_pct), has_photo: Boolean(b?.has_photo),
  };
}

export async function getCheckInFor(userId: string, date: string) {
  return withUser(userId, (tx) => getCheckIn(tx, date));
}

export async function setProgressPhoto(userId: string, date: string, path: string) {
  return withUser(userId, async (tx) => {
    await tx`
      insert into body_measurements (user_id, measured_on, photo_path) values (${userId}, ${date}, ${path})
      on conflict (user_id, measured_on) do update set photo_path = excluded.photo_path`;
  });
}

export async function listProgressPhotos(userId: string) {
  return withUser(userId, (tx) => tx<{ date: string; photo_path: string }[]>`
    select measured_on::text as date, photo_path from body_measurements where photo_path is not null order by measured_on desc limit 60`);
}

// ---------------------------------------------------------------------------
// Weekly reports
// ---------------------------------------------------------------------------

type Client = Pick<OpenAI, "responses">;

const REPORT_AI = `You write a short weekly check-in for a meal-planning app, from the numbers and notes given.
- 3–5 sentences, warm, specific and practical. Plain text, no headings or lists.
- Mention one thing that went well and one practical idea for next week, using only the facts given.
- Never shame, never say "failed", "bad" or "cheat". Occasional deviations are normal.
- Never suggest skipping meals, fasting, extreme restriction, or exercise to make up for food.
- Don't give medical advice or change targets.`;

export async function reportNarrativeAI(content: ReportContent, rules: string[], fmt: (kg: number) => string, client: Client = openai()): Promise<string> {
  const m = content.metrics;
  const facts = {
    days_logged: m.days_logged, avg_kcal: m.avg_kcal, target_kcal: m.target_kcal, avg_protein_g: m.avg_protein_g, protein_min_g: m.protein_min_g,
    meals_followed: m.meals_followed, meals_planned: m.meals_planned, replaced: m.meals_replaced, unplanned: m.unplanned,
    weight_change: m.weight_change_kg == null ? null : fmt(m.weight_change_kg), top_foods: m.top_foods.map((f) => f.name),
    went_well: content.went_well, opportunities: content.opportunities, next_week: content.next_week,
  };
  const res = await client.responses.create({
    model: env.openaiModel,
    instructions: `${REPORT_AI}\n${rules.map((r) => `- ${r}`).join("\n")}`,
    input: JSON.stringify(facts),
  });
  const text = res.output_text?.trim();
  if (!text) throw new Error("Empty narrative");
  return text.slice(0, 1500);
}

function weightFormatter(units: string) {
  return (kg: number) => (units === "metric" ? `${Math.round(Math.abs(kg) * 10) / 10} kg` : `${Math.round(Math.abs(kg) * 2.20462 * 10) / 10} lb`);
}

/** Build (or rebuild) the report for one week. Numbers are deterministic; the narrative is optional AI. */
export async function generateWeeklyReport(userId: string, week: string, opts: { useAI?: boolean } = {}) {
  const start = weekStart(week);
  const data = await withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    if (start > today) throw new HttpError(400, "That week hasn't started yet");
    const end = addDays(start, 6) < today ? addDays(start, 6) : today;
    const [days, ws, prof, foods, units, policy] = await Promise.all([
      dayStats(tx, start, end),
      weights(tx, end),
      profileWeights(tx, userId),
      tx`select coalesce(nullif(trim(description), ''), 'Unnamed') as name, count(*)::int as count from consumption_logs
         where log_date between ${start} and ${end} and voided_at is null group by 1 order by 2 desc, 1 limit 5`,
      tx`select unit_system from profiles where id = ${userId}`,
      getPolicy(tx, userId),
    ]);
    return { today, days, ws, prof, foods: foods as unknown as { name: string; count: number }[], units: (units[0]?.unit_system as string) ?? "us", policy };
  });
  const fmt = weightFormatter(data.units);
  const metrics = buildMetrics(start, data.days, data.ws, data.foods, data.prof.start, data.prof.goal);
  const obs = buildObservations(metrics, fmt, { gentle: !data.policy.proactive_adjustments });
  const content: ReportContent = { metrics, ...obs };
  let narrative = fallbackNarrative(obs);
  let by = "rules";
  if ((opts.useAI ?? true) && features.ai() && metrics.days_logged > 0) {
    try {
      narrative = await reportNarrativeAI(content, data.policy.ai_rules, fmt);
      by = "openai";
    } catch (e) {
      console.error(e);
    }
  }
  const complete = addDays(start, 6) < data.today;
  return withUser(userId, async (tx) => {
    const [row] = await tx`
      insert into weekly_reports (user_id, week_start, metrics, narrative, generated_by)
      values (${userId}, ${start}, ${tx.json({ ...content, complete } as never)}, ${narrative}, ${by})
      on conflict (user_id, week_start) do update set metrics = excluded.metrics, narrative = excluded.narrative,
        generated_by = excluded.generated_by, updated_at = now()
      returning id, week_start::text, metrics, narrative, generated_by, updated_at`;
    return row;
  });
}

export async function listReports(userId: string) {
  return withUser(userId, (tx) => tx`
    select id, week_start::text, metrics, narrative, generated_by, updated_at from weekly_reports order by week_start desc limit 52`);
}
