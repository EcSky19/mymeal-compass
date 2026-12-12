import { Suspense } from "react";
import { AssistantView } from "@/components/assistant/assistant-view";

export const metadata = { title: "AI Assistant" };

export default function AssistantPage() {
  return (
    <Suspense>
      <AssistantView />
    </Suspense>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
