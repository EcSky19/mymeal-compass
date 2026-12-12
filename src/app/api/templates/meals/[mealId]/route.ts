import { z } from "zod";
import { body, route } from "@/lib/api";
import { updateTemplateMeal } from "@/lib/services/templates";
import { lineInput, time, uuidParam } from "@/lib/validators";

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  scheduled_time: time.nullable(),
  instructions: z.string().max(4000).nullable(),
  lines: z.array(lineInput).min(1).max(60),
});

export const PUT = route<{ mealId: string }>(async ({ user, req, params }) => {
  const i = await body(req, schema);
  await updateTemplateMeal(user.id, uuidParam(params.mealId), i);
  return { ok: true };
});
