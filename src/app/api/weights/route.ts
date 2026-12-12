import { z } from "zod";
import { body, route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { isValidDate } from "@/lib/dates";
import { addWeight } from "@/lib/services/profile";

const schema = z.object({
  weight_kg: z.number().min(20).max(500),
  date: z.string().refine(isValidDate, "Invalid date"),
  note: z.string().max(500).nullable().optional(),
});

export const GET = route(async ({ user }) =>
  withUser(user.id, (tx) => tx`select id, measured_on, weight_kg, note from weight_measurements order by measured_on desc, measured_at desc limit 400`),
);

export const POST = route(async ({ user, req }) => {
  const input = await body(req, schema);
  await withUser(user.id, (tx) => addWeight(tx, user.id, input.weight_kg, input.date, input.note));
  return { ok: true };
});
