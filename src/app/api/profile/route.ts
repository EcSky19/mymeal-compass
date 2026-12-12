import { body, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { profileSchema, updateProfile } from "@/lib/services/profile";

export const PUT = route(async ({ user, req }) => {
  const input = await body(req, profileSchema);
  await withUser(user.id, (tx) => updateProfile(tx, user.id, input));
  return { ok: true };
});
