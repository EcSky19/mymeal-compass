import { route } from "@/lib/api";
import { duplicateTemplate } from "@/lib/services/templates";
import { uuidParam } from "@/lib/validators";

export const POST = route<{ id: string }>(async ({ user, params }) => ({ id: await duplicateTemplate(user.id, uuidParam(params.id)) }));
