import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { features } from "@/lib/env";
import { getConversation, sendMessage } from "@/lib/services/assistant";
import { uuid } from "@/lib/validators";

export const GET = route(async ({ user, req }) => {
  const id = new URL(req.url).searchParams.get("conversation_id");
  return { ...(await getConversation(user.id, id && uuid.safeParse(id).success ? id : null)), ai: features.ai() };
});

const input = z.object({ conversation_id: uuid.nullable().optional(), message: z.string().trim().min(1).max(2000) });

export const POST = route(async ({ user, req }) => {
  const a = await body(req, input);
  await rateLimit(user.id, "assistant", features.ai() ? 60 : 300, 3600);
  return { ...(await sendMessage(user.id, a)), ai: features.ai() };
});
