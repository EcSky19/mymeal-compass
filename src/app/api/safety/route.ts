import { body, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { localToday } from "@/lib/dates";
import { getCurrentTargets, getTimezone } from "@/lib/services/profile";
import { getSafetyOverview, saveScreening, screeningSchema } from "@/lib/services/safety";

export const GET = route(async ({ user }) =>
  withUser(user.id, async (tx) => getSafetyOverview(tx, user.id, await getCurrentTargets(tx, user.id, localToday(await getTimezone(tx, user.id))))),
);

export const PUT = route(async ({ user, req }) => {
  const input = await body(req, screeningSchema);
  await withUser(user.id, (tx) => saveScreening(tx, user.id, input));
  return { ok: true };
});
