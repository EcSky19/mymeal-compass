import { NextResponse } from "next/server";
import { z } from "zod";
import { DEV_COOKIE } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { assertDevAuthAllowed, env } from "@/lib/env";
import { errorResponse } from "@/lib/api";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

/** LOCAL DEVELOPMENT ONLY: sign in with an email, no password. Disabled unless AUTH_MODE=dev. */
export async function POST(req: Request) {
  try {
    if (env.authMode !== "dev") return NextResponse.json({ error: "Not found" }, { status: 404 });
    assertDevAuthAllowed();
    const { email } = schema.parse(await req.json());
    const [user] = await db()`
      insert into auth.users (email) values (${email})
      on conflict (email) do update set email = excluded.email returning id`;
    const res = NextResponse.json({ ok: true });
    res.cookies.set(DEV_COOKIE, `${user.id}|${email}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
