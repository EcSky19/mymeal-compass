import type { Metadata } from "next";
import { Onboarding } from "./onboarding";

export const metadata: Metadata = { title: "Welcome" };

export default function OnboardingPage() {
  return <Onboarding />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
