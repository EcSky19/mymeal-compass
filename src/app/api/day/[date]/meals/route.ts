import { z } from "zod";
import { body, route } from "@/lib/api";
import { addMealToDay } from "@/lib/services/day";
import { dateParam, lineInput, mealSlotSchema, time } from "@/lib/validators";

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  slot: mealSlotSchema,
  scheduled_time: time.nullable(),
  instructions: z.string().max(4000).nullable().optional(),
  lines: z.array(lineInput).min(1).max(60),
});

export const POST = route<{ date: string }>(async ({ user, req, params }) => {
  const input = await body(req, schema);
  return addMealToDay(user.id, dateParam(params.date), input);
});
