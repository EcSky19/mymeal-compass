"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, PlusCircle, Sparkles, SlidersHorizontal, Upload, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Bar, ProgressRing } from "@/components/ui/progress-ring";
import { Badge } from "@/components/ui/badge";
import { useMe } from "@/components/app/me-context";
import { MealCard } from "@/components/meals/meal-card";
import { UnplannedSheet } from "@/components/meals/meal-sheets";
import { useDay } from "@/components/meals/use-day";
import { AdjustBanner, AdjustSheet, useAdjustment } from "@/components/meals/ai-sheets";
import { addDays, formatLongDate, formatShortDate } from "@/lib/dates";
import { kgToDisplay, weightUnit } from "@/lib/client/format";
import type { DayDTO } from "@/lib/client/types";
import { kcal } from "@/lib/utils";

export function TodayView({ initialDate }: { initialDate?: string }) {
  const { me } = useMe();
  const [date, setDate] = useState(initialDate ?? me.today);
  const day = useDay(date);
  const [unplanned, setUnplanned] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const d = day.data;
  const isToday = date === me.today;
  const adj = useAdjustment(date, d);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">
            {isToday ? "Today" : date < me.today ? "Past day" : "Upcoming"} · Daily overview
          </p>
          <h1 className="font-display text-3xl font-semibold leading-tight md:text-4xl">{formatLongDate(date)}</h1>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft /></Button>
          {!isToday && <Button variant="secondary" size="sm" onClick={() => setDate(me.today)}>Today</Button>}
          <Button variant="ghost" size="icon-sm" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight /></Button>
        </div>
      </div>

      {day.error && !d ? <ErrorState error={day.error} onRetry={() => day.mutate()} /> : !d ? <DaySkeleton /> : (
        <>
          <Summary day={d} />
          <WeightStrip />

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Button size="lg" className="h-auto flex-col gap-1 rounded-2xl py-3 text-xs sm:flex-row sm:text-sm" onClick={() => setUnplanned(true)} disabled={date > me.today}>
              <PlusCircle className="!size-5" /> Log unplanned meal
            </Button>
            <Button size="lg" variant="sea" className="h-auto flex-col gap-1 rounded-2xl py-3 text-xs sm:flex-row sm:text-sm" asChild>
              <Link href="/explore"><MapPin className="!size-5" /> Find food nearby</Link>
            </Button>
            <Button size="lg" variant="outline" className="h-auto flex-col gap-1 rounded-2xl py-3 text-xs sm:flex-row sm:text-sm" onClick={() => setAdjusting(true)} disabled={d.meals.length === 0}>
              <SlidersHorizontal className="!size-5" /> Adjust {isToday ? "today's" : "this day's"} plan
            </Button>
          </div>
          <AdjustBanner adj={adj.data} onOpen={() => setAdjusting(true)} />

          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-semibold">{isToday ? "Today's meals" : "Meals"}</h2>
              <span className="text-sm text-muted">{d.summary.meals_done}/{d.summary.meals_total} completed</span>
            </div>
            {d.is_projection && <p className="text-xs text-muted">Preview from your weekly plan. You can replace, move or resize meals now; logging opens on the day.</p>}
            <DayMeals day={d} hook={day} />
            {d.unplanned.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-muted">Also eaten</h3>
                {d.unplanned.map((l) => (
                  <Card key={l.id} className="flex items-center gap-3 p-4">
                    <div className="flex-1">
                      <p className="font-medium">{l.description}</p>
                      <p className="text-xs text-muted">Unplanned · {l.nutrition_source === "user" ? "entered by you" : l.nutrition_source} · confidence {l.confidence}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="font-semibold">{kcal(l.kcal)} kcal</p>
                      <p className="text-xs text-muted">{l.protein_g} g protein</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => day.act({ action: "void_log", log_id: l.id })} loading={day.busy}>Remove</Button>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <AssistantNote day={d} />
        </>
      )}
      {d && adjusting && (
        <AdjustSheet date={date} adj={adj.data} open onOpenChange={setAdjusting} onRefresh={() => void adj.mutate()} onApplied={(nd) => { void day.mutate(nd, { revalidate: false }); }} />
      )}
      {d && unplanned && (
        <UnplannedSheet
          meals={d.meals}
          open
          onOpenChange={setUnplanned}
          busy={day.busy}
          onSubmit={async (v) => { if (await day.act({ action: "log_unplanned", ...v })) setUnplanned(false); }}
        />
      )}
    </div>
  );
}

function DayMeals({ day: d, hook }: { day: DayDTO; hook: ReturnType<typeof useDay> }) {
  const { me } = useMe();
  if (d.meals.length === 0) {
    if (!d.plan_id && d.date < me.today) {
      return (
        <EmptyState icon={<CalendarDays />} title="Nothing recorded for this day" action={<Button onClick={hook.startDay} loading={hook.busy}>Log this day from my plan</Button>}>
          You can still add what you ate. We&apos;ll copy your current plan for this day so you can tick things off.
        </EmptyState>
      );
    }
    return (
      <EmptyState icon={<Upload />} title={me.active_template ? "No meals planned for this day" : "Add your meal plan"} action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild><Link href="/plan/library">Create a plan for me</Link></Button>
          <Button variant="outline" asChild><Link href="/import">Import a meal plan</Link></Button>
        </div>
      }>
        {me.active_template?.starts_on && d.date < me.active_template.starts_on ? `${me.active_template.name} starts ${formatShortDate(me.active_template.starts_on)}. Log meals as you go until then.`
          : me.active_template?.starts_on && !me.active_template.repeats_weekly && d.date > addDays(me.active_template.starts_on, 6) ? `${me.active_template.name} ran for one week and doesn't repeat. Turn on "Repeat every week" in My meal plans, or log meals as you go.`
          : me.active_template ? "Your active plan has nothing on this weekday. Log meals as you go, or add one from the weekly planner." : "Upload a PDF, Word or Excel file, or paste your plan. You can also start from a sample Mediterranean plan."}
      </EmptyState>
    );
  }
  return (
    <div className="space-y-3">
      {d.meals.map((m) => (
        <MealCard
          key={m.id}
          meal={m}
          date={d.date}
          today={me.today}
          templateId={d.template_id}
          busy={hook.busy}
          onAction={hook.act}
          onMove={(to, slot) => hook.move(m.id, to, slot)}
          onFavorite={() => hook.favorite(m.id)}
        />
      ))}
    </div>
  );
}

function Summary({ day: d }: { day: DayDTO }) {
  const s = d.summary;
  const t = d.targets;
  const proteinLeft = s.protein_remaining_min_g;
  return (
    <Card className="p-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-[auto_auto_1fr] sm:items-center sm:gap-8">
        <div className="flex flex-col items-center gap-1">
          <ProgressRing value={s.consumed.kcal} max={t.calories_kcal} size={128} stroke={11} label={`${Math.round(s.consumed.kcal)} of ${t.calories_kcal} kcal`} color={s.over_kcal > 0 ? "var(--terracotta)" : "var(--olive)"}>
            <span className="font-display text-2xl font-semibold tabular-nums">{kcal(s.over_kcal > 0 ? s.over_kcal : s.remaining_kcal)}</span>
            <span className="text-[11px] text-muted">{s.over_kcal > 0 ? "kcal over" : "kcal remaining"}</span>
          </ProgressRing>
          <span className="text-xs text-muted">{kcal(s.consumed.kcal)} of {kcal(t.calories_kcal)} kcal eaten</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <ProgressRing value={s.consumed.protein_g} max={t.protein_min_g} size={128} stroke={11} color="var(--sea)" label={`${s.consumed.protein_g} of ${t.protein_min_g} g protein`}>
            <span className="font-display text-2xl font-semibold tabular-nums">{proteinLeft > 0 ? Math.round(proteinLeft) : "✓"}</span>
            <span className="text-[11px] text-muted">{proteinLeft > 0 ? "g protein to go" : "protein goal met"}</span>
          </ProgressRing>
          <span className="text-xs text-muted">{Math.round(s.consumed.protein_g)} g eaten · goal {t.protein_min_g}–{t.protein_max_g} g</span>
        </div>
        <div className="col-span-2 space-y-3 sm:col-span-1">
          <div>
            <div className="mb-1 flex justify-between text-sm"><span className="text-muted">Meals completed</span><span className="font-semibold">{s.completion_pct}%</span></div>
            <Bar value={s.completion_pct} max={100} />
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Stat label="Planned today" value={`${kcal(s.planned.kcal)} kcal`} />
            <Stat label="Eaten" value={`${kcal(s.consumed.kcal)} kcal`} />
            <Stat label="Protein eaten" value={`${Math.round(s.consumed.protein_g)} g`} />
            <Stat label="Protein left" value={`${Math.round(s.protein_remaining_min_g)} g`} />
          </div>
        </div>
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2/70 px-3 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function WeightStrip() {
  const { me } = useMe();
  const u = me.profile?.unit_system ?? "us";
  const start = kgToDisplay(me.profile?.starting_weight_kg, u);
  const current = kgToDisplay(me.latest_weight?.weight_kg ?? me.profile?.starting_weight_kg, u);
  const goal = kgToDisplay(me.profile?.goal_weight_kg, u);
  const lost = start != null && current != null ? Math.round((start - current) * 10) / 10 : null;
  const unit = weightUnit(u);
  return (
    <Link href="/progress" className="grid grid-cols-4 divide-x divide-border rounded-2xl border border-border bg-surface text-center hover:bg-surface-2/50">
      {[
        ["Current", current],
        ["Starting", start],
        ["Goal", goal],
        [lost != null && lost < 0 ? "Gained" : "Lost", lost != null ? Math.abs(lost) : null],
      ].map(([label, v]) => (
        <div key={label as string} className="px-2 py-2.5">
          <p className="text-[11px] text-muted">{label}</p>
          <p className="text-sm font-semibold tabular-nums">{v != null ? `${v} ${unit}` : "—"}</p>
        </div>
      ))}
    </Link>
  );
}

/** Deterministic, data-based note. The conversational assistant lives on its own page. */
function AssistantNote({ day: d }: { day: DayDTO }) {
  const s = d.summary;
  const upcoming = d.meals.filter((m) => m.status === "planned");
  const upcomingKcal = upcoming.reduce((a, m) => a + m.planned.kcal, 0);
  const upcomingProtein = upcoming.reduce((a, m) => a + m.planned.protein_g, 0);
  let text: string;
  if (d.meals.length === 0) text = "Once you have a plan for this day I'll keep track of what's left.";
  else if (upcoming.length === 0) {
    text = s.over_kcal > 0
      ? `You're ${kcal(s.over_kcal)} kcal over your target today. That's fine. Tomorrow's plan stays the same; no need to compensate.`
      : `All meals are done. You finished with ${kcal(s.remaining_kcal)} kcal to spare and ${Math.round(s.consumed.protein_g)} g of protein.`;
  } else {
    const fits = upcomingKcal <= s.remaining_kcal + 25;
    const names = upcoming.length > 2 ? `${upcoming.length} remaining meals` : upcoming.map((m) => m.name).join(" and ");
    const proteinOk = s.consumed.protein_g + upcomingProtein >= d.targets.protein_min_g;
    text = fits
      ? `You have ${kcal(s.remaining_kcal)} kcal left, enough for your ${names} (${kcal(upcomingKcal)} kcal). ${proteinOk ? "Protein is on track." : `Those meals bring protein to about ${Math.round(s.consumed.protein_g + upcomingProtein)} g, a little under your ${d.targets.protein_min_g} g goal.`}`
      : `Your remaining meals add up to ${kcal(upcomingKcal)} kcal and you have ${kcal(s.remaining_kcal)} kcal left. Tap “Adjust today's plan” to see slightly smaller portions that close the gap, or ask the assistant.`;
  }
  return (
    <Card className="flex gap-3 border-sea/20 bg-sea-soft/50 p-4">
      <div className="rounded-full bg-sea p-2 text-white dark:text-[#131512]"><Sparkles className="size-4" /></div>
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-sm font-semibold">Nutrition assistant <Badge variant="sea">From your logged data</Badge></p>
        <p className="text-sm">{text}</p>
        <Link href="/assistant" className="text-xs font-medium text-sea underline-offset-2 hover:underline">Ask the assistant</Link>
      </div>
    </Card>
  );
}

function DaySkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-44" />
      <Skeleton className="h-14" />
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
    </div>
  );
}
