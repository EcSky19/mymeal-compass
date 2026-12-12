import { z } from "zod";
import { body, route } from "@/lib/api";
import { extractedPlanSchema } from "@/lib/import/schema";
import { approveImport } from "@/lib/services/imports";

const schema = z.object({ import_id: z.string().uuid().nullable(), plan: extractedPlanSchema, activate: z.boolean() });

export const POST = route(async ({ user, req }) => {
  const i = await body(req, schema);
  return { id: await approveImport(user.id, i.import_id, i.plan, i.activate) };
});
