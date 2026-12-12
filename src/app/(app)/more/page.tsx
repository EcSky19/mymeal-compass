import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { SECONDARY } from "@/components/app/nav";

export default function MorePage() {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-semibold">More</h1>
      <Card className="divide-y divide-border">
        {SECONDARY.map((s) => (
          <Link key={s.href} href={s.href} className="flex items-center justify-between px-5 py-4 hover:bg-surface-2">
            {s.label} <ChevronRight className="size-4 text-muted" />
          </Link>
        ))}
      </Card>
    </div>
  );
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
