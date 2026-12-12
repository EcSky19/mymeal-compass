import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { createHealthToken, listHealthTokens } from "@/lib/services/health-sync";

export const GET = route(async ({ user }) => ({ tokens: await listHealthTokens(user.id) }));
export const POST = route(async ({ user, req }) => {
  await rateLimit(user.id, "health_token", 10, 3600);
  const { label } = await body(req, z.object({ label: z.string().max(60).default("Apple Health") }));
  return createHealthToken(user.id, label);
});
