import { rateLimit, route } from "@/lib/api";
import { searchFoods } from "@/lib/foods/external";

export const GET = route(async ({ user, req }) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  // Type-ahead calls this as the user types (debounced), so the limit is generous.
  await rateLimit(user.id, "food_search", 900, 3600);
  return { results: await searchFoods(q) };
});
