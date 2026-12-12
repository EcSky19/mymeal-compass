import { ReportsView } from "@/components/reports/reports-view";

export const metadata = { title: "Weekly reports" };

export default function ReportsPage() {
  return <ReportsView />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
