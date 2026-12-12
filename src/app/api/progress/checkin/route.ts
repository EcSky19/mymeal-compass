import { z } from "zod";
import { body, route } from "@/lib/api";
import { dateParam } from "@/lib/validators";
import { getCheckInFor, saveCheckIn } from "@/lib/services/progress";

const opt = (s: z.ZodNumber) => s.nullable().optional();
const schema = z.object({
  date: z.string(),
  steps: opt(z.number().int().min(0).max(200_000)),
  exercise_minutes: opt(z.number().int().min(0).max(1440)),
  exercise_description: z.string().trim().max(200).nullable().optional(),
  water_ml: opt(z.number().int().min(0).max(20_000)),
  sleep_hours: opt(z.number().min(0).max(24)),
  notes: z.string().trim().max(2000).nullable().optional(),
  waist_cm: opt(z.number().min(30).max(300)),
  body_fat_pct: opt(z.number().min(1).max(75)),
});

export const GET = route(async ({ user, req }) => getCheckInFor(user.id, dateParam(new URL(req.url).searchParams.get("date") ?? "")));

export const PUT = route(async ({ user, req }) => {
  const c = await body(req, schema);
  return saveCheckIn(user.id, { ...c, date: dateParam(c.date) });
});
