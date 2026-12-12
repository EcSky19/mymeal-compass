import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  const devMode = process.env.AUTH_MODE === "dev";
  return (
    <Suspense>
      <LoginForm devMode={devMode} />
    </Suspense>
  );
}
