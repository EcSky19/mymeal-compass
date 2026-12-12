/**
 * Weekly progress report: numbers computed by code, plus kind, practical observations.
 * Wording rules: no judgement, no "failed", never suggest skipping meals, extreme restriction
 * or exercising to make up for food.
 */
import { addDays } from "../dates";
import { rollingWeights, summarize, type DayStats, type NutritionSummary, type WeightPoint } from "./analytics";

export interface ReportMetrics extends NutritionSummary {
  week_start: string;
  week_end: string;
  weight_start_avg: number | null;
  weight_end_avg: number | null;
  weight_change_kg: number | null;
  total_lost_kg: number | null;
  to_goal_kg: number | null;
  progress_pct: number | null;
  top_foods: { name: string; count: number }[];
  target_kcal: number | null;
  protein_min_g: number | null;
}

export interface ReportContent {
  metrics: ReportMetrics;
  went_well: string[];
  opportunities: string[];
  next_week: string[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function buildMetrics(
  weekStartDate: string,
  days: DayStats[],
  weights: WeightPoint[],
  topFoods: { name: string; count: number }[],
  start: number | null,
  goal: number | null,
): ReportMetrics {
  const end = addDays(weekStartDate, 6);
  const inWeek = days.filter((d) => d.date >= weekStartDate && d.date <= end);
  const s = summarize(inWeek);
  const series = rollingWeights(weights.filter((w) => w.date <= end));
  const before = series.filter((x) => x.date < weekStartDate).at(-1) ?? series.find((x) => x.date >= weekStartDate) ?? null;
  const last = series.filter((x) => x.date <= end).at(-1) ?? null;
  const startAvg = before?.avg ?? null;
  const endAvg = last && last.date >= weekStartDate ? last.avg : null;
  const startKg = start ?? series[0]?.kg ?? null;
  const lost = startKg != null && endAvg != null ? r1(startKg - endAvg) : null;
  return {
    ...s,
    week_start: weekStartDate,
    week_end: end,
    weight_start_avg: startAvg,
    weight_end_avg: endAvg,
    weight_change_kg: startAvg != null && endAvg != null && before !== last ? r1(endAvg - startAvg) : null,
    total_lost_kg: lost,
    to_goal_kg: goal != null && endAvg != null ? r1(endAvg - goal) : null,
    progress_pct: startKg != null && goal != null && lost != null && startKg !== goal ? Math.max(0, Math.min(100, Math.round((lost / (startKg - goal)) * 100))) : null,
    top_foods: topFoods.slice(0, 5),
    target_kcal: s.avg_target_kcal,
    protein_min_g: inWeek.length ? Math.round(inWeek.reduce((a, d) => a + d.target_protein_min_g, 0) / inWeek.length) : null,
  };
}

/** Rule-based observations. `fmtWeight` formats kilograms in the user's units. */
export function buildObservations(m: ReportMetrics, fmtWeight: (kg: number) => string, opts: { gentle?: boolean } = {}): Omit<ReportContent, "metrics"> {
  const went_well: string[] = [];
  const opportunities: string[] = [];
  const next_week: string[] = [];

  if (m.days_logged === 0) {
    return {
      went_well: [],
      opportunities: ["No food was logged this week, so there's nothing to summarise yet."],
      next_week: ["Marking planned meals as eaten takes one tap on Today. Even a few days of logging gives a useful picture."],
    };
  }

  if (m.adherence_pct != null && m.meals_planned > 0) {
    if (m.adherence_pct >= 70) went_well.push(`You followed ${m.meals_followed} of ${m.meals_planned} planned meals (${m.adherence_pct}%). That consistency is what moves the trend.`);
    else opportunities.push(`You followed ${m.meals_followed} of ${m.meals_planned} planned meals (${m.adherence_pct}%). If some planned meals didn't suit your week, swapping them for ones you enjoy can make the plan easier to keep.`);
  }
  if (m.days_logged >= 5) went_well.push(`You logged food on ${m.days_logged} of ${m.days_total} days.`);
  else opportunities.push(`Food was logged on ${m.days_logged} of ${m.days_total} days, so averages are based on those days only.`);

  if (m.avg_protein_g != null && m.protein_min_g != null) {
    if (m.days_protein_met >= Math.ceil(m.days_logged * 0.6)) went_well.push(`Protein reached your minimum on ${m.days_protein_met} of ${m.days_logged} logged days (average ${m.avg_protein_g} g).`);
    else {
      opportunities.push(`Protein averaged ${m.avg_protein_g} g against a minimum of ${m.protein_min_g} g.`);
      next_week.push("Adding a protein-rich snack you like (Greek yogurt, eggs, tuna, or a shake) on busier days is an easy way to close the gap.");
    }
  }

  if (m.avg_kcal != null && m.target_kcal != null) {
    const diff = m.avg_kcal - m.target_kcal;
    if (Math.abs(diff) <= m.target_kcal * 0.1) went_well.push(`Calories averaged ${m.avg_kcal} kcal, close to your ${m.target_kcal} kcal target.`);
    else if (diff > 0) {
      opportunities.push(`Calories averaged ${m.avg_kcal} kcal, about ${Math.round(diff)} kcal above target on logged days.`);
      next_week.push("When a day runs over, “Adjust today's plan” can trim upcoming portions a little. A single high day doesn't undo a week.");
    } else if (diff < -m.target_kcal * 0.2 && !opts.gentle) {
      opportunities.push(`Calories averaged ${m.avg_kcal} kcal, well under your ${m.target_kcal} kcal target. Eating too little tends to make a plan harder to keep, so it's worth making sure you're eating your planned meals.`);
    }
  }

  if (m.unplanned >= 3) {
    opportunities.push(`There were ${m.unplanned} unplanned entries this week. That's normal; life happens.`);
    next_week.push("Saving a couple of go-to options as favorites (or checking Find food near me when you're out) can make those moments easier.");
  }
  if (m.meals_replaced > 0) went_well.push(`You adapted ${m.meals_replaced} meal${m.meals_replaced === 1 ? "" : "s"} with a replacement instead of skipping.`);

  if (m.weight_change_kg != null) {
    if (m.weight_change_kg < -0.05) went_well.push(`Your 7-day average weight went down ${fmtWeight(-m.weight_change_kg)} this week.`);
    else opportunities.push(`Your 7-day average weight ${m.weight_change_kg > 0.05 ? `went up ${fmtWeight(m.weight_change_kg)}` : "held steady"} this week. Weight often stalls for a week or two from water, salt, sleep or hormones even when things are on track; the trend over several weeks matters more.`);
  } else {
    next_week.push("A few weigh-ins a week, at the same time of day, make the trend clearer.");
  }

  if (m.top_foods.length) went_well.push(`Most eaten: ${m.top_foods.slice(0, 3).map((f) => f.name).join(", ")}.`);
  if (!next_week.length) next_week.push("Keep doing what worked this week. Check the plan for anything you'd like to swap before Monday.");

  return { went_well, opportunities, next_week };
}

/** Plain-text fallback narrative when AI isn't configured. */
export function fallbackNarrative(c: Omit<ReportContent, "metrics">): string {
  const first = c.went_well[0] ?? c.opportunities[0] ?? "";
  const tip = c.next_week[0] ?? "";
  return [first, tip].filter(Boolean).join(" ");
}
