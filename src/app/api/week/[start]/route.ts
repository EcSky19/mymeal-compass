import { route } from "@/lib/api";
import { weekStart } from "@/lib/dates";
import { getWeek } from "@/lib/services/day";
import { dateParam } from "@/lib/validators";

export const GET = route<{ start: string }>(async ({ user, params }) => getWeek(user.id, weekStart(dateParam(params.start))));
