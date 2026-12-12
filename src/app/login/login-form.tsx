"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/client/api";

export function LoginForm({ devMode }: { devMode: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "That sign-in link has expired. Please try again." : null);
  const [notice, setNotice] = useState<string | null>(null);
  const next = params.get("next")?.startsWith("/") && !params.get("next")?.startsWith("//") ? params.get("next")! : "/today";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (devMode) {
        await api("/api/auth/dev-login", { body: { email } });
        router.replace(next);
        router.refresh();
        return;
      }
      const { supabaseBrowser } = await import("@/lib/supabase/client");
      const supabase = supabaseBrowser();
      const redirect = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setNotice("Check your email for a sign-in link.");
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        if (data.session) router.replace("/onboarding");
        else setNotice("Check your email to confirm your account, then come back to sign in.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <Link href="/" className="flex items-center justify-center gap-2 font-display text-2xl font-semibold"><Compass className="size-7 text-olive" /> MyMeal Compass</Link>
        <Card className="p-6">
          <h1 className="font-display text-2xl font-semibold">{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-muted">{mode === "signup" ? "Free and private. Your data stays yours." : "Sign in to see today's plan."}</p>
          {devMode && (
            <p className="mt-3 rounded-xl bg-terracotta-soft px-3 py-2 text-xs text-terracotta">
              Development sign-in: enter any email. No password is checked. This mode is disabled in production.
            </p>
          )}
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field label="Email">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {!devMode && mode !== "magic" && (
              <Field label="Password">
                <Input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            )}
            {error && <p className="text-sm text-terracotta" role="alert">{error}</p>}
            {notice && <p className="text-sm text-olive" role="status">{notice}</p>}
            <Button type="submit" className="w-full" loading={busy}>
              {devMode ? "Continue" : mode === "signup" ? "Create account" : mode === "magic" ? "Email me a link" : "Sign in"}
            </Button>
          </form>
          {!devMode && (
            <div className="mt-4 flex flex-col items-center gap-1 text-sm">
              {mode !== "magic" && <button className="text-muted hover:text-foreground" onClick={() => setMode("magic")}>Email me a sign-in link instead</button>}
              {mode === "signup" ? (
                <button className="text-olive" onClick={() => setMode("signin")}>I already have an account</button>
              ) : (
                <button className="text-olive" onClick={() => setMode("signup")}>New here? Create an account</button>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
