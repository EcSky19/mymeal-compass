import { route } from "@/lib/api";
import { searchFoods } from "@/lib/foods/external";

export const GET = route(async ({ req }) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return { results: await searchFoods(q) };
});
