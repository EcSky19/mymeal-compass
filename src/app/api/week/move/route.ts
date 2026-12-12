import { z } from "zod";
import { body, route } from "@/lib/api";
import { isValidDate } from "@/lib/dates";
import { moveMeal } from "@/lib/services/day";
import { mealSlotSchema } from "@/lib/validators";

const schema = z.object({
  from_date: z.string().refine(isValidDate),
  to_date: z.string().refine(isValidDate),
  meal_id: z.string().uuid(),
  to_slot: mealSlotSchema.optional(),
});

export const POST = route(async ({ user, req }) => {
  const i = await body(req, schema);
  return moveMeal(user.id, i.from_date, i.meal_id, i.to_date, i.to_slot);
});
