import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { features } from "@/lib/env";
import { suggestReplacements } from "@/lib/services/suggestions";
import { dateParam, uuid } from "@/lib/validators";

const input = z.object({
  meal_id: uuid,
  context: z.enum(["home", "work", "traveling", "restaurant", "grocery", "takeout"]),
  note: z.string().trim().max(300).nullable().optional(),
});

export const POST = route<{ date: string }>(async ({ user, req, params }) => {
  const date = dateParam(params.date);
  const a = await body(req, input);
  if (features.ai()) await rateLimit(user.id, "replacements", 40, 3600);
  return suggestReplacements(user.id, date, a.meal_id, a.context, a.note ?? null);
});
