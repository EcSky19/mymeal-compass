/**
 * Apple Health samples sent by an iOS Shortcut (pure parsing and unit conversion).
 * Web apps can't read HealthKit directly, so a Shortcut reads the samples the user chooses
 * and posts them with a personal token. Nothing is read without that Shortcut.
 */
import { z } from "zod";

export const SAMPLE_TYPES = ["weight", "body_fat", "waist", "steps", "exercise_minutes", "water", "sleep"] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];

export const sampleSchema = z.object({
  type: z.enum(SAMPLE_TYPES),
  value: z.coerce.number().finite(),
  unit: z.string().trim().max(20).optional().nullable(),
  date: z.string().trim().min(8).max(40),
  id: z.string().trim().max(200).optional().nullable(),
});
export const payloadSchema = z.object({ samples: z.array(sampleSchema).min(1).max(500) });
export type Sample = z.infer<typeof sampleSchema>;

export interface Normalized {
  type: SampleType;
  date: string; // local YYYY-MM-DD
  value: number; // kg, %, cm, steps, minutes, ml, hours
  id: string | null;
}

/** Accepts "2026-12-12", ISO date-times, or Shortcuts' "Dec 12, 2026 at 7:05 AM". Uses the user's time zone. */
export function sampleDate(raw: string, timeZone: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const cleaned = s.replace(/\s+at\s+/i, " ");
  const t = Date.parse(cleaned);
  if (Number.isNaN(t)) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

const u = (x?: string | null) => (x ?? "").toLowerCase().replace(/\s+/g, "");

export function convert(type: SampleType, value: number, unit?: string | null): number | null {
  const un = u(unit);
  switch (type) {
    case "weight": {
      const kg = un === "lb" || un === "lbs" || un === "pound" || un === "pounds" ? value * 0.45359237 : un === "st" ? value * 6.35029 : un === "g" ? value / 1000 : value;
      return kg >= 20 && kg <= 500 ? Math.round(kg * 100) / 100 : null;
    }
    case "body_fat": {
      const pct = value > 0 && value < 1 && un !== "%" ? value * 100 : value; // HealthKit may send 0.24
      return pct >= 1 && pct <= 75 ? Math.round(pct * 10) / 10 : null;
    }
    case "waist": {
      const cm = un === "in" || un === "inch" || un === "inches" ? value * 2.54 : un === "m" ? value * 100 : value;
      return cm >= 30 && cm <= 300 ? Math.round(cm * 10) / 10 : null;
    }
    case "steps":
      return value >= 0 && value <= 200_000 ? Math.round(value) : null;
    case "exercise_minutes": {
      const min = un === "h" || un === "hr" || un === "hours" ? value * 60 : un === "s" || un === "sec" ? value / 60 : value;
      return min >= 0 && min <= 1440 ? Math.round(min) : null;
    }
    case "water": {
      const ml = un === "l" || un === "liter" || un === "litre" ? value * 1000
        : un === "floz" || un === "fl_oz" || un === "oz" ? value * 29.5735
        : un === "cup" || un === "cups" ? value * 236.588 : value;
      return ml >= 0 && ml <= 20_000 ? Math.round(ml) : null;
    }
    case "sleep": {
      const h = un === "min" || un === "minutes" ? value / 60 : un === "s" || un === "sec" ? value / 3600 : value;
      return h >= 0 && h <= 24 ? Math.round(h * 10) / 10 : null;
    }
  }
}

/** Normalise and validate; for daily totals (steps, water…) the last value per day wins. */
export function normalizeSamples(samples: Sample[], timeZone: string, today: string): { ok: Normalized[]; rejected: number } {
  const ok: Normalized[] = [];
  let rejected = 0;
  for (const s of samples) {
    const date = sampleDate(s.date, timeZone);
    const value = convert(s.type, s.value, s.unit);
    if (!date || date > today || value == null) {
      rejected++;
      continue;
    }
    ok.push({ type: s.type, date, value, id: s.id?.trim() || null });
  }
  return { ok, rejected };
}
