import { z } from "zod";
import { body, route } from "@/lib/api";
import { decideAction } from "@/lib/services/assistant";
import { uuid } from "@/lib/validators";

const input = z.object({ message_id: uuid, action_id: z.string().min(1).max(40), decision: z.enum(["confirm", "dismiss"]) });

export const POST = route(async ({ user, req }) => {
  const a = await body(req, input);
  return decideAction(user.id, a.message_id, a.action_id, a.decision);
});
