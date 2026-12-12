import type { Metadata } from "next";
import { WeekPlanner } from "@/components/plan/week-planner";

export const metadata: Metadata = { title: "Meal Plan" };

export default function PlanPage() {
  return <WeekPlanner />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
