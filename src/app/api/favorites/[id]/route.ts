import { route } from "@/lib/api";
import { deleteFavorite } from "@/lib/services/favorites";
import { uuidParam } from "@/lib/validators";

export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  await deleteFavorite(user.id, uuidParam(params.id));
  return { ok: true };
});
