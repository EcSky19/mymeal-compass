import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComingSoon } from "@/components/app/coming-soon";

export const metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Explore</p>
        <h1 className="font-display text-3xl font-semibold">Find food near me</h1>
      </div>
      <ComingSoon phase="Phase 3" title="Nearby meals that fit your plan" icon={<MapPin />} items={[
        "Asks for your location only when you open this page, or use an address or ZIP code",
        "Real businesses from Google Places: restaurants, delis, grocery stores, takeout",
        "Specific menu items with estimated calories and protein, source and confidence",
        "Distance, travel time, opening hours, price, rating, directions and ordering links",
        "Filters for distance, price, cuisine, calories, protein and dietary preferences",
        "Choose one to replace your planned meal and recalculate the rest of your day",
      ]}>
        Nothing on this page is invented: businesses, menus, prices and hours will come from real data, and estimates will be labelled.
      </ComingSoon>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/today">Replace a meal from your plan or favorites</Link></Button>
        <Button variant="outline" asChild><Link href="/today">Log an unplanned meal</Link></Button>
      </div>
    </div>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
