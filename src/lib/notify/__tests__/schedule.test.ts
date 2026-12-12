import { describe, expect, it } from "vitest";
import { dueReminders, inQuietHours, nowIn, parsePrefs, toMinutes, type ReminderState } from "../schedule";

const state = (o: Partial<ReminderState> = {}): ReminderState => ({
  meal_times: { breakfast: "08:00", lunch: "12:30", snack: "16:00", dinner: "19:00" },
  pending: [{ slot: "lunch", name: "Greek salad with chicken" }],
  unlogged_count: 0, weighed_today: false, tomorrow_first_meal: null, already_sent: new Set(), ...o,
});
const at = (hhmm: string, dow = 3) => ({ date: "2026-12-09", minutes: toMinutes(hhmm), dow });

describe("notification prefs", () => {
  it("defaults to off and fills missing fields", () => {
    const p = parsePrefs({});
    expect(p.push).toBe(false);
    expect(dueReminders(p, at("12:30"), state())).toEqual([]);
    expect(parsePrefs({ push: true, quiet: { start: "21:00" } }).quiet.start).toBe("21:00");
  });
});

describe("due reminders", () => {
  const on = parsePrefs({ push: true, meals: { breakfast: true, lunch: true, snack: true, dinner: true }, meal_lead_minutes: 15, quiet: { start: "22:00", end: "07:00" } });
  it("reminds about a pending meal shortly before it", () => {
    const r = dueReminders(on, at("12:20"), state());
    expect(r.map((x) => x.kind)).toEqual(["meal_lunch"]);
    expect(r[0].title).toBe("Lunch in 15 min");
    expect(r[0].body).toBe("Greek salad with chicken");
  });
  it("skips meals already logged and reminders already sent today", () => {
    expect(dueReminders(on, at("12:20"), state({ pending: [] }))).toEqual([]);
    expect(dueReminders(on, at("12:20"), state({ already_sent: new Set(["meal_lunch"]) }))).toEqual([]);
  });
  it("doesn't fire before its time or after the window", () => {
    expect(dueReminders(on, at("12:00"), state())).toEqual([]);
    expect(dueReminders(on, at("14:00"), state())).toEqual([]);
  });
  it("nudges for logging and weigh-ins only when they still apply", () => {
    const p = parsePrefs({ push: true, log_reminder: { on: true, time: "20:30" }, weight: { on: true, time: "07:30", days: [3] } });
    expect(dueReminders(p, at("20:40"), state({ pending: [], unlogged_count: 2 })).map((r) => r.kind)).toEqual(["log_reminder"]);
    expect(dueReminders(p, at("20:40"), state({ pending: [], unlogged_count: 0 }))).toEqual([]);
    expect(dueReminders(p, at("07:35"), state({ pending: [] })).map((r) => r.kind)).toEqual(["weight"]);
    expect(dueReminders(p, at("07:35"), state({ pending: [], weighed_today: true }))).toEqual([]);
    expect(dueReminders(p, at("07:35", 4), state({ pending: [] }))).toEqual([]);
  });
  it("uses gentle wording", () => {
    const p = parsePrefs({ push: true, log_reminder: { on: true, time: "20:30" }, weight: { on: true, time: "20:30", days: [1, 2, 3, 4, 5, 6, 7] } });
    const text = dueReminders(p, at("20:31"), state({ pending: [], unlogged_count: 1 })).map((r) => `${r.title} ${r.body}`).join(" ").toLowerCase();
    expect(text).not.toMatch(/forgot|missed|failed|don't forget|you should|!/);
  });
  it("stays silent in quiet hours, including ones that cross midnight", () => {
    expect(inQuietHours({ start: "22:00", end: "07:00" }, toMinutes("23:30"))).toBe(true);
    expect(inQuietHours({ start: "22:00", end: "07:00" }, toMinutes("06:59"))).toBe(true);
    expect(inQuietHours({ start: "22:00", end: "07:00" }, toMinutes("07:00"))).toBe(false);
    const late = parsePrefs({ push: true, prep_tomorrow: { on: true, time: "22:15" } });
    expect(dueReminders(late, at("22:20"), state({ pending: [], tomorrow_first_meal: "Overnight oats" }))).toEqual([]);
  });
});

describe("local time", () => {
  it("converts to the user's time zone with Monday = 1", () => {
    const n = nowIn("America/New_York", new Date("2026-12-14T03:30:00Z")); // Sunday 22:30 in New York
    expect(n.date).toBe("2026-12-13");
    expect(n.minutes).toBe(22 * 60 + 30);
    expect(n.dow).toBe(7);
  });
});
