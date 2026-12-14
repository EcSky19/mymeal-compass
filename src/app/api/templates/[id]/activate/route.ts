import { z } from "zod";
import { body, route } from "@/lib/api";
import { activateTemplate } from "@/lib/services/templates";
import { uuidParam } from "@/lib/validators";

const schema = z.object({
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  repeats_weekly: z.boolean().optional(),
});

/** Make a plan active from a start date (default today), or change the active plan's schedule. */
export const POST = route<{ id: string }>(async ({ user, params, req }) => {
  const i = await body(req, schema);
  await activateTemplate(user.id, uuidParam(params.id), i);
  return { ok: true };
});
