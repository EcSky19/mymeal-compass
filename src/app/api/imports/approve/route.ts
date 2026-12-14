import { z } from "zod";
import { body, route } from "@/lib/api";
import { extractedPlanSchema } from "@/lib/import/schema";
import { approveImport } from "@/lib/services/imports";

const schema = z.object({
  import_id: z.string().uuid().nullable(),
  plan: extractedPlanSchema,
  activate: z.boolean(),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  repeats_weekly: z.boolean().optional(),
});

export const POST = route(async ({ user, req }) => {
  const i = await body(req, schema);
  return { id: await approveImport(user.id, i.import_id, i.plan, i.activate, { starts_on: i.starts_on, repeats_weekly: i.repeats_weekly }) };
});
