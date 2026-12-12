"use client";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/states";
import { ComingSoon } from "@/components/app/coming-soon";
import { useMe } from "@/components/app/me-context";
import { useApi } from "@/lib/client/api";
import type { DayDTO } from "@/lib/client/types";
import { weekStart } from "@/lib/dates";
import { kcal } from "@/lib/utils";

/**
 * Phase 1: answers the most common questions straight from logged data (no AI).
 * Phase 2 adds the conversational assistant with tool calling and confirmations.
 */
export function AssistantView() {
  const { me } = useMe();
  const { data: day } = useApi<DayDTO>(`/api/day/${me.today}`);
  const { data: week } = useApi<{ days: DayDTO[] }>(`/api/week/${weekStart(me.today)}`);

  const past = week?.days.filter((d) => d.date <= me.today && d.meals.length) ?? [];
  const meals = past.flatMap((d) => d.meals.filter((m) => m.status !== "replaced"));
  const done = meals.filter((m) => ["completed", "partial", "modified"].includes(m.status)).length;
  const replaced = past.flatMap((d) => d.meals).filter((m) => m.status === "replaced").length;
  const unplanned = past.reduce((a, d) => a + d.unplanned.length, 0);
  const logged = past.filter((d) => d.summary.consumed.kcal > 0);
  const avg = logged.length ? logged.reduce((a, d) => a + d.summary.consumed.kcal, 0) / logged.length : 0;
  const avgP = logged.length ? logged.reduce((a, d) => a + d.summary.consumed.protein_g, 0) / logged.length : 0;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">AI Assistant</p>
        <h1 className="font-display text-3xl font-semibold">Your nutrition assistant</h1>
        <p className="text-sm text-muted">Quick answers from what you&apos;ve actually logged.</p>
      </div>
      {!day || !week ? <Skeleton className="h-48" /> : (
        <div className="grid gap-3 md:grid-cols-2">
          <QA q="How many calories do I have remaining?">
            {day.summary.over_kcal > 0 ? `You're ${kcal(day.summary.over_kcal)} kcal over today's ${kcal(day.targets.calories_kcal)} kcal target. That's okay; tomorrow starts fresh.` : `${kcal(day.summary.remaining_kcal)} kcal of your ${kcal(day.targets.calories_kcal)} kcal target. You've eaten ${kcal(day.summary.consumed.kcal)} kcal so far.`}
          </QA>
          <QA q="Am I getting enough protein?">
            {day.summary.protein_remaining_min_g > 0
              ? `${Math.round(day.summary.consumed.protein_g)} g so far today. You need about ${Math.round(day.summary.protein_remaining_min_g)} g more to reach ${day.targets.protein_min_g} g. Your planned meals still have ${Math.round(day.meals.filter((m) => m.status === "planned").reduce((a, m) => a + m.planned.protein_g, 0))} g.`
              : `Yes. ${Math.round(day.summary.consumed.protein_g)} g today, within or above your ${day.targets.protein_min_g}–${day.targets.protein_max_g} g goal.`}
          </QA>
          <QA q="What should I eat next?">
            {(() => {
              const next = day.meals.find((m) => m.status === "planned");
              return next ? `Your next planned meal is ${next.name} (${kcal(next.planned.kcal)} kcal, ${next.planned.protein_g} g protein).` : "Everything planned for today is done.";
            })()}
          </QA>
          <QA q="How well did I follow my plan this week?">
            {meals.length ? `${done} of ${meals.length} planned meals eaten so far this week (${Math.round((done / meals.length) * 100)}%). ${replaced} replaced, ${unplanned} unplanned. ${logged.length ? `Average ${kcal(avg)} kcal and ${Math.round(avgP)} g protein on days you logged.` : ""}` : "No meals planned this week yet."}
          </QA>
        </div>
      )}
      <ComingSoon phase="Phase 2" title="Ask anything, adjust your day" icon={<Sparkles />} items={[
        "“I had pizza for lunch. What should I eat for dinner?”", "Natural-language and photo meal logging with confidence levels",
        "At least three replacement ideas that fit your calories, protein and preferences", "Side-by-side adjustments for the rest of the day; accept all or one by one",
        "Never suggests skipping meals, extreme restriction or compensatory exercise", "Asks before changing anything",
      ]} />
      <Button variant="outline" asChild><Link href="/today">Back to today</Link></Button>
    </div>
  );
}

function QA({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-sm font-semibold">{q}</p>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </Card>
  );
}
