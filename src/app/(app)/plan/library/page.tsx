import type { Metadata } from "next";
import { PlanLibrary } from "@/components/plan/plan-library";

export const metadata: Metadata = { title: "Plan library" };

export default function LibraryPage() {
  return <PlanLibrary />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
