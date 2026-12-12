import { z } from "zod";
import { body, route } from "@/lib/api";
import { subscribe, unsubscribe } from "@/lib/services/notifications";

const sub = z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(5).max(100) }) });

export const POST = route(async ({ user, req }) => subscribe(user.id, await body(req, sub), req.headers.get("user-agent")));
export const DELETE = route(async ({ user, req }) => {
  const b = await body(req, z.object({ endpoint: z.string().url().max(2000).nullable() }));
  return unsubscribe(user.id, b.endpoint);
});
