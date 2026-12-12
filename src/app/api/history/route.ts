import { HttpError, route } from "@/lib/api";
import { addDays, isValidDate } from "@/lib/dates";
import { getHistory } from "@/lib/services/history";

export const GET = route(async ({ user, req }) => {
  const url = new URL(req.url);
  const to = url.searchParams.get("to") ?? new Date().toISOString().slice(0, 10);
  const from = url.searchParams.get("from") ?? addDays(to, -30);
  if (!isValidDate(from) || !isValidDate(to) || from > to) throw new HttpError(400, "Invalid date range");
  return getHistory(user.id, from, to);
});
