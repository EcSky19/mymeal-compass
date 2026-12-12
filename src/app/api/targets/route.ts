import { body, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { setTargets, targetsSchema } from "@/lib/services/profile";

export const PUT = route(async ({ user, req }) => {
  const input = await body(req, targetsSchema);
  await withUser(user.id, (tx) => setTargets(tx, user.id, input));
  return { ok: true };
});
