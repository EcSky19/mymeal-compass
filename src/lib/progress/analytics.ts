/**
 * Progress analytics (pure, no I/O). Every chart and report number comes from here.
 * Weight is shown as a 7-day rolling average so normal daily ups and downs don't dominate.
 */
import { addDays, weekStart } from "../dates";

export type Range = "week" | "month" | "3m" | "6m" | "year";
export const RANGES: { id: Range; label: string; days: number }[] = [
  { id: "week", label: "Week", days: 7 },
  { id: "month", label: "Month", days: 30 },
  { id: "3m", label: "3 mo", days: 91 },
  { id: "6m", label: "6 mo", days: 182 },
  { id: "year", label: "Year", days: 365 },
];

export function rangeStart(today: string, range: Range): string {
  const r = RANGES.find((x) => x.id === range) ?? RANGES[1];
  return addDays(today, -(r.days - 1));
}

/** Charts of 3 months or more are grouped by week so they stay readable. */
export function bucketSize(range: Range): "day" | "week" {
  return range === "week" || range === "month" ? "day" : "week";
}

export interface DayStats {
  date: string;
  target_kcal: number;
  target_protein_min_g: number;
  target_protein_max_g: number;
  planned_kcal: number;
  planned_protein_g: number;
  eaten_kcal: number;
  eaten_protein_g: number;
  meals_planned: number; // meals from the plan that day
  meals_followed: number; // eaten as planned, partly, or with changes
  meals_replaced: number;
  meals_skipped: number;
  unplanned: number; // unplanned entries logged
  logs: number; // any food logged at all
}

export interface WeightPoint { date: string; kg: number }
export interface ActivityPoint { date: string; steps: number | null; exercise_minutes: number | null; water_ml: number | null; sleep_hours: number | null }
export interface BodyPoint { date: string; waist_cm: number | null; body_fat_pct: number | null }

const r1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** One value per day (the last weigh-in of the day), then a trailing 7-calendar-day average. */
export function rollingWeights(points: WeightPoint[], window = 7): { date: string; kg: number; avg: number }[] {
  const byDay = new Map<string, number>();
  for (const p of [...points].sort((a, b) => a.date.localeCompare(b.date))) byDay.set(p.date, p.kg);
  const days = [...byDay.entries()].map(([date, kg]) => ({ date, kg }));
  return days.map((d) => {
    const from = addDays(d.date, -(window - 1));
    const win = days.filter((x) => x.date >= from && x.date <= d.date);
    return { date: d.date, kg: r1(d.kg), avg: r1(mean(win.map((x) => x.kg))!) };
  });
}

/** Average weight per Monday–Sunday week and the change from the previous week with data. */
export function weeklyWeightChanges(points: WeightPoint[]): { week: string; avg: number; change: number | null }[] {
  const byDay = new Map<string, number>(); // last weigh-in of each day, as in rollingWeights
  for (const p of [...points].sort((a, b) => a.date.localeCompare(b.date))) byDay.set(p.date, p.kg);
  const groups = new Map<string, number[]>();
  for (const [date, kg] of byDay) {
    const w = weekStart(date);
    groups.set(w, [...(groups.get(w) ?? []), kg]);
  }
  const weeks = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, kgs]) => ({ week, avg: r1(mean(kgs)!) }));
  return weeks.map((w, i) => ({ ...w, change: i === 0 ? null : r1(w.avg - weeks[i - 1].avg) }));
}

/** Days with anything logged count toward averages; empty days aren't treated as zero intake. */
export function loggedDays(days: DayStats[]): DayStats[] {
  return days.filter((d) => d.logs > 0);
}

export interface NutritionSummary {
  days_logged: number;
  days_total: number;
  avg_kcal: number | null;
  avg_protein_g: number | null;
  avg_planned_kcal: number | null;
  avg_target_kcal: number | null;
  days_near_target: number; // within ±10 % of the calorie target
  days_protein_met: number;
  meals_planned: number;
  meals_followed: number;
  meals_replaced: number;
  meals_skipped: number;
  unplanned: number;
  adherence_pct: number | null;
}

export function summarize(days: DayStats[]): NutritionSummary {
  const logged = loggedDays(days);
  // Adherence counts only days with something logged: an unlogged day is unknown, not a 0 % day.
  const planned = logged.reduce((a, d) => a + d.meals_planned, 0);
  const followed = logged.reduce((a, d) => a + d.meals_followed, 0);
  const avg = (f: (d: DayStats) => number, xs = logged) => { const m = mean(xs.map(f)); return m == null ? null : Math.round(m); };
  return {
    days_logged: logged.length,
    days_total: days.length,
    avg_kcal: avg((d) => d.eaten_kcal),
    avg_protein_g: avg((d) => d.eaten_protein_g),
    avg_planned_kcal: avg((d) => d.planned_kcal, days.filter((d) => d.planned_kcal > 0)),
    avg_target_kcal: avg((d) => d.target_kcal, days),
    days_near_target: logged.filter((d) => Math.abs(d.eaten_kcal - d.target_kcal) <= d.target_kcal * 0.1).length,
    days_protein_met: logged.filter((d) => d.eaten_protein_g >= d.target_protein_min_g).length,
    meals_planned: planned,
    meals_followed: followed,
    meals_replaced: days.reduce((a, d) => a + d.meals_replaced, 0),
    meals_skipped: days.reduce((a, d) => a + d.meals_skipped, 0),
    unplanned: days.reduce((a, d) => a + d.unplanned, 0),
    adherence_pct: planned ? Math.round((followed / planned) * 100) : null,
  };
}

export interface ChartPoint {
  key: string; // date or week start
  label: string;
  eaten_kcal: number | null;
  planned_kcal: number | null;
  target_kcal: number | null;
  protein_g: number | null;
  protein_min_g: number | null;
  protein_max_g: number | null;
  adherence_pct: number | null;
  unplanned: number;
}

/** Calorie, protein, adherence and unplanned series, by day or by week. */
export function nutritionSeries(days: DayStats[], size: "day" | "week"): ChartPoint[] {
  const groups = new Map<string, DayStats[]>();
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = size === "day" ? d.date : weekStart(d.date);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  return [...groups.entries()].map(([key, ds]) => {
    const logged = loggedDays(ds);
    const planned = logged.reduce((a, d) => a + d.meals_planned, 0);
    const m = (xs: number[]) => { const v = mean(xs); return v == null ? null : Math.round(v); };
    return {
      key,
      label: key,
      eaten_kcal: m(logged.map((d) => d.eaten_kcal)),
      planned_kcal: m(ds.filter((d) => d.planned_kcal > 0).map((d) => d.planned_kcal)),
      target_kcal: m(ds.map((d) => d.target_kcal)),
      protein_g: m(logged.map((d) => d.eaten_protein_g)),
      protein_min_g: m(ds.map((d) => d.target_protein_min_g)),
      protein_max_g: m(ds.map((d) => d.target_protein_max_g)),
      adherence_pct: planned ? Math.round((logged.reduce((a, d) => a + d.meals_followed, 0) / planned) * 100) : null,
      unplanned: ds.reduce((a, d) => a + d.unplanned, 0),
    };
  });
}

/** Activity averages by day or week (missing values stay missing). */
export function activitySeries(points: ActivityPoint[], size: "day" | "week") {
  const groups = new Map<string, ActivityPoint[]>();
  for (const p of [...points].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = size === "day" ? p.date : weekStart(p.date);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const m = (xs: (number | null)[]) => { const v = mean(xs.filter((x): x is number => x != null)); return v == null ? null : r1(v); };
  return [...groups.entries()].map(([key, ps]) => ({
    key,
    steps: m(ps.map((p) => p.steps)) == null ? null : Math.round(m(ps.map((p) => p.steps))!),
    exercise_minutes: m(ps.map((p) => p.exercise_minutes)),
    water_ml: m(ps.map((p) => p.water_ml)) == null ? null : Math.round(m(ps.map((p) => p.water_ml))!),
    sleep_hours: m(ps.map((p) => p.sleep_hours)),
  }));
}

export interface WeightSummary {
  latest_avg: number | null;
  start_kg: number | null;
  lost_kg: number | null; // positive = lost
  to_goal_kg: number | null;
  progress_pct: number | null;
  change_in_range_kg: number | null; // 7-day average at the end minus at the start of the range
  weekly_rate_kg: number | null;
}

export function weightSummary(all: WeightPoint[], rangeFrom: string, start: number | null, goal: number | null): WeightSummary {
  const series = rollingWeights(all);
  const latest = series.at(-1)?.avg ?? null;
  const startKg = start ?? series[0]?.kg ?? null;
  const inRange = series.filter((s) => s.date >= rangeFrom);
  let change: number | null = null;
  let rate: number | null = null;
  if (inRange.length >= 2) {
    change = r1(inRange.at(-1)!.avg - inRange[0].avg);
    const days = (Date.parse(inRange.at(-1)!.date) - Date.parse(inRange[0].date)) / 864e5;
    rate = days >= 6 ? Math.round((change / days) * 7 * 100) / 100 : null;
  }
  const lost = startKg != null && latest != null ? r1(startKg - latest) : null;
  const toGoal = goal != null && latest != null ? r1(latest - goal) : null;
  const pct = startKg != null && goal != null && lost != null && startKg !== goal ? Math.max(0, Math.min(100, Math.round((lost / (startKg - goal)) * 100))) : null;
  return { latest_avg: latest, start_kg: startKg, lost_kg: lost, to_goal_kg: toGoal, progress_pct: pct, change_in_range_kg: change, weekly_rate_kg: rate };
}
