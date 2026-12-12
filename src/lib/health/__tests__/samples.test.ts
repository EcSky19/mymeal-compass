import { describe, expect, it } from "vitest";
import { convert, normalizeSamples, payloadSchema, sampleDate } from "../samples";

describe("Apple Health samples", () => {
  it("parses plain dates, ISO times and Shortcuts dates in the user's zone", () => {
    expect(sampleDate("2026-12-10", "UTC")).toBe("2026-12-10");
    expect(sampleDate("2026-12-11T02:00:00Z", "America/Los_Angeles")).toBe("2026-12-10");
    expect(sampleDate("Dec 10, 2026 at 7:05 AM", "UTC")).toBe("2026-12-10");
    expect(sampleDate("not a date", "UTC")).toBeNull();
  });
  it("converts units and rejects implausible values", () => {
    expect(convert("weight", 220, "lb")).toBeCloseTo(99.79, 1);
    expect(convert("weight", 5, "kg")).toBeNull();
    expect(convert("body_fat", 0.24, null)).toBe(24);
    expect(convert("waist", 36, "in")).toBeCloseTo(91.4, 1);
    expect(convert("water", 2, "L")).toBe(2000);
    expect(convert("sleep", 450, "min")).toBe(7.5);
    expect(convert("exercise_minutes", 1.5, "hr")).toBe(90);
    expect(convert("steps", -5, null)).toBeNull();
  });
  it("normalises a batch and counts rejected samples, including future dates", () => {
    const { ok, rejected } = normalizeSamples([
      { type: "weight", value: 206, unit: "lb", date: "2026-12-10", id: "abc" },
      { type: "steps", value: 8000, date: "2026-12-10" },
      { type: "steps", value: 9000, date: "2026-12-20" },
      { type: "weight", value: 2, unit: "kg", date: "2026-12-10" },
    ], "UTC", "2026-12-12");
    expect(ok).toHaveLength(2);
    expect(rejected).toBe(2);
    expect(ok[0].id).toBe("abc");
  });
  it("limits batch size and sample types", () => {
    expect(payloadSchema.safeParse({ samples: [] }).success).toBe(false);
    expect(payloadSchema.safeParse({ samples: [{ type: "heart_rate", value: 60, date: "2026-12-10" }] }).success).toBe(false);
  });
});
