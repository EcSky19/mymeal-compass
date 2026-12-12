import { body, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { preferencesSchema, updatePreferences } from "@/lib/services/profile";

export const PUT = route(async ({ user, req }) => {
  const input = await body(req, preferencesSchema);
  await withUser(user.id, (tx) => updatePreferences(tx, user.id, input));
  return { ok: true };
});
