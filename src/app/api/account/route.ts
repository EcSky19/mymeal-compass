import { NextResponse } from "next/server";
import { z } from "zod";
import { body, route } from "@/lib/api";
import { DEV_COOKIE } from "@/lib/auth/session";
import { deleteAccount } from "@/lib/services/account";

const schema = z.object({ confirm: z.literal("DELETE") });

export const DELETE = route(async ({ user, req }) => {
  await body(req, schema);
  await deleteAccount(user.id);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(DEV_COOKIE);
  return res;
});
