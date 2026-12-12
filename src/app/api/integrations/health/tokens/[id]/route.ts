import { route } from "@/lib/api";
import { uuidParam } from "@/lib/validators";
import { revokeHealthToken } from "@/lib/services/health-sync";

export const DELETE = route<{ id: string }>(async ({ user, params }) => ({ tokens: await revokeHealthToken(user.id, uuidParam(params.id)) }));
