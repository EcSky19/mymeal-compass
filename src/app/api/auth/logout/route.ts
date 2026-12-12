import { NextResponse } from "next/server";
import { DEV_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST() {
  if (env.authMode === "supabase") await (await supabaseServer()).auth.signOut();
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(DEV_COOKIE);
  return res;
}
