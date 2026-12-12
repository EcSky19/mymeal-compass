import { ProgressView } from "@/components/progress/progress-view";

export const metadata = { title: "Progress" };

export default function ProgressPage() {
  return <ProgressView />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
