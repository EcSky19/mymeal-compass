import type { Metadata } from "next";
import { TemplatesList } from "@/components/plan/templates-list";

export const metadata: Metadata = { title: "My meal plans" };

export default function TemplatesPage() {
  return <TemplatesList />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
