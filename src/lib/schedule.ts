/** Meal plan schedules: which plan runs on which dates. Pure, no I/O. */
import { addDays } from "./dates";

export type ScheduleState = "current" | "upcoming" | "ended" | "unscheduled";

export interface ScheduleInfo {
  starts_on: string | null;
  /** Last date the plan is used: the day before the next plan starts, or day 7 when it doesn't repeat. */
  ends_on: string | null;
  repeats_weekly: boolean;
  state: ScheduleState;
}

/** Pure: work out each plan's date range from the start dates. Exported for tests. */
export function computeSchedules(
  rows: { id: string; starts_on: string | null; repeats_weekly: boolean }[],
  today: string,
): Map<string, ScheduleInfo> {
  const out = new Map<string, ScheduleInfo>();
  const scheduled = rows.filter((r) => r.starts_on).sort((a, b) => (a.starts_on! < b.starts_on! ? -1 : 1));
  for (const r of rows) {
    if (!r.starts_on) out.set(r.id, { starts_on: null, ends_on: null, repeats_weekly: r.repeats_weekly, state: "unscheduled" });
  }
  scheduled.forEach((r, i) => {
    const next = scheduled[i + 1];
    const ends = [next ? addDays(next.starts_on!, -1) : null, r.repeats_weekly ? null : addDays(r.starts_on!, 6)]
      .filter((d): d is string => !!d)
      .sort()[0] ?? null;
    const state: ScheduleState = r.starts_on! > today ? "upcoming" : ends && ends < today ? "ended" : "current";
    out.set(r.id, { starts_on: r.starts_on, ends_on: ends, repeats_weekly: r.repeats_weekly, state });
  });
  return out;
}
