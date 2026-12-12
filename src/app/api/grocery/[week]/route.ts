import { z } from "zod";
import { body, route } from "@/lib/api";
import { dateParam } from "@/lib/validators";
import { getGroceryState, saveGroceryState } from "@/lib/services/grocery";

const schema = z.object({
  checks: z.record(z.string().max(200), z.enum(["bought", "home"])).refine((r) => Object.keys(r).length <= 500, "Too many items"),
  people: z.number().int().min(1).max(20),
});

export const GET = route<{ week: string }>(async ({ user, params }) => getGroceryState(user.id, dateParam(params.week)));
export const PUT = route<{ week: string }>(async ({ user, req, params }) => saveGroceryState(user.id, dateParam(params.week), await body(req, schema)));
