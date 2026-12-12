import { route } from "@/lib/api";
import { RANGES, type Range } from "@/lib/progress/analytics";
import { getAnalytics } from "@/lib/services/progress";

export const GET = route(async ({ user, req }) => {
  const r = new URL(req.url).searchParams.get("range") ?? "month";
  const range = (RANGES.some((x) => x.id === r) ? r : "month") as Range;
  return getAnalytics(user.id, range);
});
