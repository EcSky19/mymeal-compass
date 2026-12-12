import type { Metadata } from "next";
import { Suspense } from "react";
import { TodayFromQuery } from "@/components/today/today-from-query";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return (
    <Suspense>
      <TodayFromQuery />
    </Suspense>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
