import { Suspense } from "react";
import { ExploreView } from "@/components/explore/explore-view";

export const metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <Suspense>
      <ExploreView />
    </Suspense>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
