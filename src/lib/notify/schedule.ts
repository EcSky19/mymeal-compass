/**
 * Reminder scheduling (pure). Every reminder is opt-in, sent at most once per local day,
 * skipped when it's no longer relevant (meal already logged, already weighed), and worded
 * without guilt: no "missed", "forgot", "failed" or streaks.
 */
import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const toggle = (t: string) => z.object({ on: z.boolean().default(false), time: time.default(t) });

export const notificationPrefsSchema = z.object({
  push: z.boolean().default(false),
  meals: z.object({
    breakfast: z.boolean().default(false), lunch: z.boolean().default(false), snack: z.boolean().default(false), dinner: z.boolean().default(false),
  }).default({ breakfast: false, lunch: false, snack: false, dinner: false }),
  meal_lead_minutes: z.union([z.literal(0), z.literal(15), z.literal(30)]).default(15),
  log_reminder: toggle("20:30").default({ on: false, time: "20:30" }),
  weight: toggle("07:30").extend({ days: z.array(z.number().int().min(1).max(7)).max(7).default([1, 4]) }).default({ on: false, time: "07:30", days: [1, 4] }),
  grocery: toggle("10:00").extend({ day: z.number().int().min(1).max(7).default(6) }).default({ on: false, time: "10:00", day: 6 }),
  weekly_report: toggle("09:00").extend({ day: z.number().int().min(1).max(7).default(1) }).default({ on: false, time: "09:00", day: 1 }),
  prep_tomorrow: toggle("19:30").default({ on: false, time: "19:30" }),
  quiet: z.object({ start: time.default("21:30"), end: time.default("07:00") }).default({ start: "21:30", end: "07:00" }),
});
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

export function parsePrefs(raw: unknown): NotificationPrefs {
  const r = notificationPrefsSchema.safeParse(raw ?? {});
  return r.success ? r.data : notificationPrefsSchema.parse({});
}

export type Kind = "meal_breakfast" | "meal_lunch" | "meal_snack" | "meal_dinner" | "log_reminder" | "weight" | "grocery" | "weekly_report" | "prep_tomorrow";

export interface Reminder { kind: Kind; title: string; body: string; url: string }

export interface NowLocal {
  date: string; // YYYY-MM-DD
  minutes: number; // minutes since local midnight
  dow: number; // 1 = Monday … 7 = Sunday
}

export interface ReminderState {
  meal_times: Record<string, string>;
  /** Today's planned meals not yet logged, skipped or replaced, by slot. */
  pending: { slot: string; name: string }[];
  /** Meals today that were planned but are still unlogged, for the evening nudge. */
  unlogged_count: number;
  weighed_today: boolean;
  tomorrow_first_meal: string | null;
  already_sent: Set<Kind>;
}

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Due if the scheduled time passed within the last hour (cron may run late) and it wasn't sent today. */
export const WINDOW_MIN = 60;
function dueAt(scheduled: number, now: number): boolean {
  return now >= scheduled && now - scheduled < WINDOW_MIN;
}

export function inQuietHours(q: { start: string; end: string }, now: number): boolean {
  const s = toMinutes(q.start), e = toMinutes(q.end);
  if (s === e) return false;
  return s < e ? now >= s && now < e : now >= s || now < e;
}

const SLOT_WORD: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };

export function dueReminders(p: NotificationPrefs, now: NowLocal, s: ReminderState): Reminder[] {
  if (!p.push) return [];
  const out: Reminder[] = [];
  const add = (r: Reminder) => { if (!s.already_sent.has(r.kind)) out.push(r); };

  for (const slot of ["breakfast", "lunch", "snack", "dinner"] as const) {
    if (!p.meals[slot]) continue;
    const t = s.meal_times[slot];
    if (!t) continue;
    const meal = s.pending.find((m) => m.slot === slot);
    if (!meal) continue; // already logged, skipped or replaced
    if (dueAt(toMinutes(t) - p.meal_lead_minutes, now.minutes)) {
      add({ kind: `meal_${slot}`, title: `${SLOT_WORD[slot]}${p.meal_lead_minutes ? ` in ${p.meal_lead_minutes} min` : " time"}`, body: meal.name, url: "/today" });
    }
  }
  if (p.log_reminder.on && s.unlogged_count > 0 && dueAt(toMinutes(p.log_reminder.time), now.minutes)) {
    add({
      kind: "log_reminder",
      title: "Quick check-in",
      body: s.unlogged_count === 1 ? "One meal from today isn't logged yet. Tap to update it whenever suits you." : `${s.unlogged_count} meals from today aren't logged yet. Tap to update them whenever suits you.`,
      url: "/today",
    });
  }
  if (p.weight.on && p.weight.days.includes(now.dow) && !s.weighed_today && dueAt(toMinutes(p.weight.time), now.minutes)) {
    add({ kind: "weight", title: "Weigh-in", body: "If it suits you, record today's weight. The 7-day average does the rest.", url: "/progress" });
  }
  if (p.grocery.on && p.grocery.day === now.dow && dueAt(toMinutes(p.grocery.time), now.minutes)) {
    add({ kind: "grocery", title: "Grocery list ready", body: "Your shopping list for the week ahead is up to date.", url: "/grocery" });
  }
  if (p.weekly_report.on && p.weekly_report.day === now.dow && dueAt(toMinutes(p.weekly_report.time), now.minutes)) {
    add({ kind: "weekly_report", title: "Your weekly report", body: "Last week's summary is ready, with what went well and an idea or two for this week.", url: "/reports" });
  }
  if (p.prep_tomorrow.on && s.tomorrow_first_meal && dueAt(toMinutes(p.prep_tomorrow.time), now.minutes)) {
    add({ kind: "prep_tomorrow", title: "For tomorrow", body: `First up: ${s.tomorrow_first_meal}. Anything to prep tonight?`, url: "/plan" });
  }
  if (inQuietHours(p.quiet, now.minutes)) return [];
  return out;
}

/** Local date, minutes and ISO weekday for a time zone. */
export function nowIn(timeZone: string, at = new Date()): NowLocal {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(at).map((p) => [p.type, p.value]),
  );
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), dow };
}
