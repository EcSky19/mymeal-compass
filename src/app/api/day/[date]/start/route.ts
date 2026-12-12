import { route } from "@/lib/api";
import { startPastDay } from "@/lib/services/day";
import { dateParam } from "@/lib/validators";

export const POST = route<{ date: string }>(async ({ user, params }) => startPastDay(user.id, dateParam(params.date)));
