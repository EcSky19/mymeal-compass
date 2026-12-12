import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoginForm, type OAuthProvider } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const KNOWN: OAuthProvider[] = ["google", "facebook"];

/** Read at request time, so turning a provider on only needs a restart, not a rebuild. */
async function Login() {
  await connection();
  const devMode = process.env.AUTH_MODE === "dev";
  const providers = (process.env.AUTH_PROVIDERS ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is OAuthProvider => (KNOWN as string[]).includes(p));
  return <LoginForm devMode={devMode} providers={devMode ? [] : providers} />;
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
