import { route } from "@/lib/api";
import { getDay } from "@/lib/services/day";
import { dateParam } from "@/lib/validators";

export const GET = route<{ date: string }>(async ({ user, params }) => getDay(user.id, dateParam(params.date)));
