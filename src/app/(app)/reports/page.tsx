import { FileBarChart } from "lucide-react";
import { ComingSoon } from "@/components/app/coming-soon";

export const metadata = { title: "Weekly reports" };

export default function ReportsPage() {
  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl font-semibold">Weekly reports</h1>
      <ComingSoon phase="Phase 4" title="Your week, explained kindly" icon={<FileBarChart />} items={[
        "Average daily calories and protein", "Weight trend and progress toward your goal", "Completed, replaced and unplanned meals",
        "Plan adherence and your most eaten foods", "What worked well and practical ideas for next week", "No judgement, ever",
      ]}>Until then, your <a className="text-olive underline" href="/history">food history</a> and the weekly planner show planned versus actual for every day.</ComingSoon>
    </div>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
