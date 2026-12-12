import { z } from "zod";
import { body, route } from "@/lib/api";
import { archiveTemplate, getTemplate, renameTemplate } from "@/lib/services/templates";
import { uuidParam } from "@/lib/validators";

export const GET = route<{ id: string }>(async ({ user, params }) => getTemplate(user.id, uuidParam(params.id)));

const patch = z.object({ name: z.string().trim().min(1).max(200), description: z.string().max(2000).nullable() });
export const PATCH = route<{ id: string }>(async ({ user, req, params }) => {
  const i = await body(req, patch);
  await renameTemplate(user.id, uuidParam(params.id), i.name, i.description);
  return { ok: true };
});

export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  await archiveTemplate(user.id, uuidParam(params.id));
  return { ok: true };
});
