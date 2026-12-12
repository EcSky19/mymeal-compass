import { body, rateLimit, route } from "@/lib/api";
import { findNearby } from "@/lib/services/nearby";
import { searchInput } from "../schema";

export const POST = route(async ({ user, req }) => {
  const a = await body(req, searchInput);
  await rateLimit(user.id, "places_search", 40, 3600);
  return findNearby(user.id, {
    location: a.location ?? null, query: a.query || null, category: a.category, radius_m: a.radius_m, open_now: a.open_now,
    max_price: a.max_price ?? null, vegetarian: a.vegetarian, min_rating: a.min_rating ?? null, travel_mode: a.travel_mode,
    max_kcal: a.max_kcal ?? null, min_protein_g: a.min_protein_g ?? null, date: a.date ?? null, meal_id: a.meal_id ?? null,
  });
});
