import { describe, expect, it } from "vitest";
import { planCoversDate } from "../dates";
import { computeSchedules } from "../schedule";

describe("planCoversDate", () => {
  it("starts on the start date and repeats by default", () => {
    const p = { starts_on: "2026-12-21", repeats_weekly: true };
    expect(planCoversDate(p, "2026-12-20")).toBe(false);
    expect(planCoversDate(p, "2026-12-21")).toBe(true);
    expect(planCoversDate(p, "2027-03-01")).toBe(true);
  });
  it("covers only 7 days when it does not repeat", () => {
    const p = { starts_on: "2026-12-21", repeats_weekly: false };
    expect(planCoversDate(p, "2026-12-27")).toBe(true);
    expect(planCoversDate(p, "2026-12-28")).toBe(false);
  });
});

describe("computeSchedules", () => {
  const today = "2026-12-14";
  it("ends a plan the day before the next one starts", () => {
    const s = computeSchedules(
      [
        { id: "a", starts_on: "2026-11-01", repeats_weekly: true },
        { id: "b", starts_on: "2026-12-21", repeats_weekly: true },
        { id: "c", starts_on: null, repeats_weekly: true },
      ],
      today,
    );
    expect(s.get("a")).toEqual({ starts_on: "2026-11-01", ends_on: "2026-12-20", repeats_weekly: true, state: "current" });
    expect(s.get("b")).toEqual({ starts_on: "2026-12-21", ends_on: null, repeats_weekly: true, state: "upcoming" });
    expect(s.get("c")?.state).toBe("unscheduled");
  });
  it("marks a one-week plan as ended after its week", () => {
    const s = computeSchedules([{ id: "a", starts_on: "2026-12-01", repeats_weekly: false }], today);
    expect(s.get("a")).toMatchObject({ ends_on: "2026-12-07", state: "ended" });
  });
  it("uses the earlier of one-week end and next start", () => {
    const s = computeSchedules(
      [
        { id: "a", starts_on: "2026-12-10", repeats_weekly: false },
        { id: "b", starts_on: "2026-12-12", repeats_weekly: true },
      ],
      today,
    );
    expect(s.get("a")).toMatchObject({ ends_on: "2026-12-11", state: "ended" });
    expect(s.get("b")?.state).toBe("current");
  });
});
