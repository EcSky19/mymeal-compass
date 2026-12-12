import { route } from "@/lib/api";
import { discardImport } from "@/lib/services/imports";
import { uuidParam } from "@/lib/validators";

export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  await discardImport(user.id, uuidParam(params.id));
  return { ok: true };
});
