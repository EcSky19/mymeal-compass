import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Landing for email confirmation, magic links and Google / Facebook sign-in.
 * New accounts go on to /today, where the app shell sends anyone without a finished profile to onboarding.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/today";
  // A provider that was cancelled or refused comes back with ?error=... and no code.
  if (url.searchParams.get("error")) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
