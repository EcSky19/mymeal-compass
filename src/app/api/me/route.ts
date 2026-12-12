import { route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { features } from "@/lib/env";
import { ensureProfile, getProfileBundle } from "@/lib/services/profile";

export const GET = route(async ({ user }) => {
  await withUser(user.id, (tx) => ensureProfile(tx, user.id, user.email));
  const bundle = await getProfileBundle(user.id);
  return { user: { id: user.id, email: user.email }, ...bundle, features: { ai: features.ai(), storage: features.storage() } };
});
