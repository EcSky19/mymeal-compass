import { route } from "@/lib/api";
import { removeMeal } from "@/lib/services/day";
import { dateParam, uuidParam } from "@/lib/validators";

export const DELETE = route<{ date: string; mealId: string }>(async ({ user, params }) =>
  removeMeal(user.id, dateParam(params.date), uuidParam(params.mealId)),
);
