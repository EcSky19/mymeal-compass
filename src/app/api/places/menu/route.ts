import { body, rateLimit, route } from "@/lib/api";
import { features } from "@/lib/env";
import { menuForPlace } from "@/lib/services/nearby";
import { menuInput } from "../schema";

export const POST = route(async ({ user, req }) => {
  const a = await body(req, menuInput);
  if (a.lookup) await rateLimit(user.id, "menu_lookup", 15, 3600);
  else if (features.ai()) await rateLimit(user.id, "menu_estimate", 40, 3600);
  return menuForPlace(user.id, {
    place: a.place, text: a.text ?? null, lookup: a.lookup, date: a.date ?? null, meal_id: a.meal_id ?? null,
    max_kcal: a.max_kcal ?? null, min_protein_g: a.min_protein_g ?? null,
  });
});
