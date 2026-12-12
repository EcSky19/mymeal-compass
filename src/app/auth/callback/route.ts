import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { publicOrigin } from "@/lib/origin";
import { supabaseServer } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/**
 * Landing for email confirmation, magic links and Google / Facebook sign-in.
 * Handles both the PKCE `code` (needs the same browser that started sign-in) and a `token_hash`
 * (works in any browser, if the Supabase email template links here with one).
 * New accounts go on to /today, where the app shell sends anyone without a finished profile to onboarding.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = publicOrigin(req.headers, req.url);
  const go = (path: string) => NextResponse.redirect(new URL(path, origin));
  const next = url.searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/today";

  // A cancelled provider sign-in or an expired email link comes back with ?error=... and no code.
  if (url.searchParams.get("error")) return go(url.searchParams.get("error_code") === "otp_expired" ? "/login?error=expired" : "/login?error=oauth");

  const supabase = await supabaseServer();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return go(safeNext);
    console.warn("auth callback: verifyOtp failed:", error.message);
    return go("/login?error=expired");
  }
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return go(safeNext);
    // Usually the link was opened in a different browser or app than the one that signed up.
    // Supabase has already confirmed the email by this point, so signing in with the password works.
    console.warn("auth callback: code exchange failed:", error.message);
    return go("/login?error=browser");
  }
  return go("/login?error=link");
}
