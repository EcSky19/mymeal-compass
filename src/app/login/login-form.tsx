"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/client/api";

export type OAuthProvider = "google" | "facebook";

const PROVIDER_LABEL: Record<OAuthProvider, string> = { google: "Google", facebook: "Facebook" };

function ProviderIcon({ provider }: { provider: OAuthProvider }) {
  if (provider === "google") {
    return (
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.6 6.7 2.6 12s4.2 9.5 9.4 9.5c5.4 0 9-3.8 9-9.2 0-.6-.1-1.1-.2-1.6H12z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
    </svg>
  );
}

const ERRORS: Record<string, string> = {
  link: "That sign-in link has expired. Please try again.",
  oauth: "Sign-in with that account didn't finish. Please try again, or use your email.",
};

export function LoginForm({ devMode, providers = [] }: { devMode: boolean; providers?: OAuthProvider[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? (ERRORS[params.get("error")!] ?? ERRORS.link) : null);
  const [notice, setNotice] = useState<string | null>(null);
  const next = params.get("next")?.startsWith("/") && !params.get("next")?.startsWith("//") ? params.get("next")! : "/today";

  async function withProvider(provider: OAuthProvider) {
    setBusy(true);
    setError(null);
    try {
      const { supabaseBrowser } = await import("@/lib/supabase/client");
      const { error } = await supabaseBrowser().auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      // The browser is now leaving for the provider's sign-in page.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
      setBusy(false);
    }
  }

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
          {providers.length > 0 && (
            <div className="mt-5 space-y-2">
              {providers.map((p) => (
                <Button key={p} type="button" variant="outline" className="w-full" disabled={busy} onClick={() => withProvider(p)}>
                  <ProviderIcon provider={p} /> Continue with {PROVIDER_LABEL[p]}
                </Button>
              ))}
              <div className="flex items-center gap-3 pt-2 text-xs text-muted">
                <span className="h-px flex-1 bg-border" /> or use your email <span className="h-px flex-1 bg-border" />
              </div>
            </div>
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
        <p className="text-center text-xs text-muted">
          By continuing you agree to how we handle your data in our <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      </div>
    </div>
  );
}
