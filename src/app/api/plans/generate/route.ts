import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { generatePlanForUser } from "@/lib/services/suggestions";

const input = z.object({
  style: z.string().min(1).max(40),
  mode: z.enum(["standard", "ai"]).default("standard"),
  seed: z.number().int().min(0).max(1000).optional(),
});

export const POST = route(async ({ user, req }) => {
  const a = await body(req, input);
  await rateLimit(user.id, a.mode === "ai" ? "plan_ai" : "plan_generate", a.mode === "ai" ? 10 : 60, 3600);
  return generatePlanForUser(user.id, a);
});
