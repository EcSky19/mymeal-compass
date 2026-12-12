import { z } from "zod";
import { body, route } from "@/lib/api";
import { isValidDate } from "@/lib/dates";
import { swapMeals } from "@/lib/services/day";

const ref = z.object({ date: z.string().refine(isValidDate), meal_id: z.string().uuid() });
const schema = z.object({ a: ref, b: ref });

export const POST = route(async ({ user, req }) => {
  const i = await body(req, schema);
  return swapMeals(user.id, { date: i.a.date, mealId: i.a.meal_id }, { date: i.b.date, mealId: i.b.meal_id });
});
