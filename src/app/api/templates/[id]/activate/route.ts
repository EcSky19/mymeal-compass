import { route } from "@/lib/api";
import { activateTemplate } from "@/lib/services/templates";
import { uuidParam } from "@/lib/validators";

export const POST = route<{ id: string }>(async ({ user, params }) => {
  await activateTemplate(user.id, uuidParam(params.id));
  return { ok: true };
});
