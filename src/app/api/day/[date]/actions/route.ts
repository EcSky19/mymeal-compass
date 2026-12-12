import { body, route } from "@/lib/api";
import { runDayAction } from "@/lib/services/actions";
import { dateParam, dayAction } from "@/lib/validators";

export const POST = route<{ date: string }>(async ({ user, req, params }) => {
  const date = dateParam(params.date);
  const a = await body(req, dayAction);
  return runDayAction(user.id, date, a);
});
