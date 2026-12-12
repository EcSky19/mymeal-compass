import { route } from "@/lib/api";
import { getAdjustment } from "@/lib/services/suggestions";
import { dateParam } from "@/lib/validators";

export const GET = route<{ date: string }>(async ({ user, params }) => getAdjustment(user.id, dateParam(params.date)));
