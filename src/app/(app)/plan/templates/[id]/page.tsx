import type { Metadata } from "next";
import { Suspense } from "react";
import { TemplateDetail } from "@/components/plan/template-detail";

export const metadata: Metadata = { title: "Meal plan" };

export default function TemplatePage() {
  return (
    <Suspense>
      <TemplateDetail />
    </Suspense>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
