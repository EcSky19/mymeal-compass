import type { Metadata } from "next";
import { ImportFlow } from "@/components/import/import-flow";

export const metadata: Metadata = { title: "Import a meal plan" };

export default function ImportPage() {
  return <ImportFlow />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
