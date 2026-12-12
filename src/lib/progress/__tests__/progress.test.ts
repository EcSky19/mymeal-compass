import { describe, expect, it } from "vitest";
import { bucketSize, nutritionSeries, rangeStart, rollingWeights, summarize, weeklyWeightChanges, weightSummary, type DayStats } from "../analytics";
import { buildMetrics, buildObservations, fallbackNarrative } from "../report";

const day = (date: string, o: Partial<DayStats> = {}): DayStats => ({
  date, target_kcal: 2000, target_protein_min_g: 120, target_protein_max_g: 160, planned_kcal: 2000, planned_protein_g: 130,
  eaten_kcal: 0, eaten_protein_g: 0, meals_planned: 4, meals_followed: 0, meals_replaced: 0, meals_skipped: 0, unplanned: 0, logs: 0, ...o,
});
const fmt = (kg: number) => `${kg.toFixed(1)} kg`;

describe("ranges", () => {
  it("starts the range the right number of days back and picks bucket size", () => {
    expect(rangeStart("2026-12-12", "week")).toBe("2026-12-06");
    expect(bucketSize("week")).toBe("day");
    expect(bucketSize("month")).toBe("day");
    expect(bucketSize("3m")).toBe("week");
    expect(bucketSize("year")).toBe("week");
  });
});

describe("rolling weights", () => {
  it("keeps the last weigh-in per day and averages over 7 calendar days", () => {
    const r = rollingWeights([
      { date: "2026-12-01", kg: 100 }, { date: "2026-12-01", kg: 99 }, { date: "2026-12-03", kg: 98 }, { date: "2026-12-10", kg: 96 },
    ]);
    expect(r.map((x) => x.date)).toEqual(["2026-12-01", "2026-12-03", "2026-12-10"]);
    expect(r[0].kg).toBe(99);
    expect(r[1].avg).toBeCloseTo(98.5, 1);
    expect(r[2].avg).toBe(96); // 12-03 is outside the 7-day window
  });
  it("computes week-over-week changes of the weekly average", () => {
    const w = weeklyWeightChanges([{ date: "2026-11-30", kg: 100 }, { date: "2026-12-02", kg: 99 }, { date: "2026-12-08", kg: 98 }]);
    expect(w).toHaveLength(2);
    expect(w[0].change).toBeNull();
    expect(w[1].change).toBeCloseTo(-1.5, 1);
  });
  it("uses the last weigh-in of a day for weekly averages too", () => {
    const w = weeklyWeightChanges([{ date: "2026-11-30", kg: 100 }, { date: "2026-12-07", kg: 105 }, { date: "2026-12-07", kg: 99 }]);
    expect(w[1].change).toBe(-1);
  });
  it("summarises loss, goal and progress from the trend, not single readings", () => {
    const s = weightSummary([{ date: "2026-11-01", kg: 100 }, { date: "2026-12-10", kg: 95 }], "2026-11-01", 100, 90);
    expect(s.lost_kg).toBe(5);
    expect(s.to_goal_kg).toBe(5);
    expect(s.progress_pct).toBe(50);
    expect(s.weekly_rate_kg).toBeLessThan(0);
  });
});

describe("nutrition summary", () => {
  it("averages only over logged days and counts near-target days", () => {
    const s = summarize([
      day("2026-12-07", { eaten_kcal: 1950, eaten_protein_g: 125, logs: 3, meals_followed: 4 }),
      day("2026-12-08", { eaten_kcal: 2500, eaten_protein_g: 100, logs: 4, meals_followed: 2 }),
      day("2026-12-09"),
    ]);
    expect(s.days_logged).toBe(2);
    expect(s.days_total).toBe(3);
    expect(s.avg_kcal).toBe(2225);
    expect(s.days_near_target).toBe(1);
    expect(s.days_protein_met).toBe(1);
    expect(s.adherence_pct).toBe(75); // 6 of 8 planned meals on logged days; the unlogged day is not counted
  });
  it("builds weekly buckets for long ranges", () => {
    const days = Array.from({ length: 14 }, (_, i) => day(`2026-11-${String(16 + i).padStart(2, "0")}`, { eaten_kcal: 2000, logs: 1 }));
    expect(nutritionSeries(days, "week").length).toBe(2);
    expect(nutritionSeries(days, "day").length).toBe(14);
  });
});

describe("weekly report", () => {
  const week = Array.from({ length: 7 }, (_, i) => day(`2026-12-0${i + 1}`.replace("0010", "10"), { eaten_kcal: 2050, eaten_protein_g: 130, logs: 3, meals_followed: 3 }));
  it("computes metrics and the weekly weight change", () => {
    const m = buildMetrics("2026-11-30", week, [{ date: "2026-11-28", kg: 100 }, { date: "2026-12-05", kg: 99 }], [{ name: "Greek yogurt", count: 5 }], 102, 90);
    expect(m.week_end).toBe("2026-12-06");
    expect(m.weight_change_kg).toBe(-1); // 11-28 falls outside the 7-day window on 12-05
    expect(m.total_lost_kg).toBeGreaterThan(0);
    expect(m.top_foods[0].name).toBe("Greek yogurt");
  });
  it("uses kind wording and never suggests skipping meals or exercising food off", () => {
    const m = buildMetrics("2026-11-30", week.map((d) => ({ ...d, eaten_kcal: 2600, unplanned: 1 })), [], [], null, null);
    const o = buildObservations(m, fmt);
    const text = [...o.went_well, ...o.opportunities, ...o.next_week].join(" ").toLowerCase();
    expect(text).not.toMatch(/fail|bad|cheat|skip (a |your )?meal|burn it off|exercise more|guilt/);
    expect(o.next_week.length).toBeGreaterThan(0);
    expect(fallbackNarrative(o).length).toBeGreaterThan(10);
  });
  it("handles a week with nothing logged without blame", () => {
    const o = buildObservations(buildMetrics("2026-11-30", [day("2026-11-30")], [], [], null, null), fmt);
    expect(o.went_well).toEqual([]);
    expect(o.opportunities[0]).toMatch(/nothing to summarise/);
  });
  it("leaves out the under-eating note in gentle mode", () => {
    const low = buildMetrics("2026-11-30", week.map((d) => ({ ...d, eaten_kcal: 1200 })), [], [], null, null);
    expect(buildObservations(low, fmt).opportunities.join(" ")).toMatch(/under your/);
    expect(buildObservations(low, fmt, { gentle: true }).opportunities.join(" ")).not.toMatch(/under your/);
  });
});
