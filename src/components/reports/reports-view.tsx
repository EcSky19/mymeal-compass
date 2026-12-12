"use client";
import { useState } from "react";
import { FileBarChart, RefreshCw, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { kgToDisplay, weightUnit } from "@/lib/client/format";
import { addDays, formatShortDate, weekStart } from "@/lib/dates";
import type { ReportContent } from "@/lib/progress/report";

interface Report { id: string; week_start: string; metrics: ReportContent & { complete: boolean }; narrative: string | null; generated_by: string; updated_at: string }

export function ReportsView() {
  const { me } = useMe();
  const { data, mutate } = useApi<{ reports: Report[]; ai: boolean }>("/api/reports");
  const [busy, setBusy] = useState<string | null>(null);
  const thisWeek = weekStart(me.today);
  const lastWeek = addDays(thisWeek, -7);

  async function make(week: string) {
    setBusy(week);
    try {
      await api("/api/reports", { body: { week } });
      await mutate();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const has = (w: string) => data?.reports.some((r) => r.week_start === w);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Weekly reports</p>
        <h1 className="font-display text-3xl font-semibold">Your week, explained kindly</h1>
        <p className="text-sm text-muted">Numbers are calculated from what you logged. {data?.ai ? "A short summary is written by AI from those numbers only." : ""} No judgement, ever.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!has(lastWeek) && <Button loading={busy === lastWeek} onClick={() => make(lastWeek)}><Sparkles /> Prepare last week&apos;s report</Button>}
        <Button variant="outline" loading={busy === thisWeek} onClick={() => make(thisWeek)}>{has(thisWeek) ? "Update this week so far" : "This week so far"}</Button>
      </div>
      {!data ? <Skeleton className="h-72" /> : data.reports.length === 0 ? (
        <EmptyState icon={<FileBarChart />} title="No reports yet">Reports are prepared each Monday for the week before, or whenever you ask. Turn on the weekly report reminder in Settings to get a nudge.</EmptyState>
      ) : data.reports.map((r) => <ReportCard key={r.id} r={r} busy={busy === r.week_start} onRefresh={() => make(r.week_start)} />)}
    </div>
  );
}

function ReportCard({ r, busy, onRefresh }: { r: Report; busy: boolean; onRefresh: () => void }) {
  const { me } = useMe();
  const u = me.profile?.unit_system ?? "us";
  const unit = weightUnit(u);
  const m = r.metrics.metrics;
  const wt = (kg: number | null) => (kg == null ? "—" : `${kgToDisplay(Math.abs(kg), u)} ${unit}`);
  const tiles: [string, string][] = [
    ["Avg calories", m.avg_kcal != null ? `${m.avg_kcal.toLocaleString()} kcal` : "—"],
    ["Avg protein", m.avg_protein_g != null ? `${m.avg_protein_g} g` : "—"],
    ["Plan adherence", m.adherence_pct != null ? `${m.adherence_pct}%` : "—"],
    ["Days logged", `${m.days_logged} of ${m.days_total}`],
    ["Planned meals eaten", `${m.meals_followed} of ${m.meals_planned}`],
    ["Replaced", String(m.meals_replaced)],
    ["Skipped", String(m.meals_skipped)],
    ["Unplanned entries", String(m.unplanned)],
    ["Weight trend", m.weight_change_kg == null ? "—" : m.weight_change_kg < -0.05 ? `down ${wt(m.weight_change_kg)}` : m.weight_change_kg > 0.05 ? `up ${wt(m.weight_change_kg)}` : "steady"],
    ["Lost since start", m.total_lost_kg == null ? "—" : m.total_lost_kg < 0 ? `gained ${wt(m.total_lost_kg)}` : wt(m.total_lost_kg)],
    ["To goal", m.to_goal_kg == null ? "—" : m.to_goal_kg <= 0 ? "Reached" : wt(m.to_goal_kg)],
    ["Goal progress", m.progress_pct != null ? `${m.progress_pct}%` : "—"],
  ];
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold">{formatShortDate(m.week_start)} – {formatShortDate(m.week_end)}</h2>
          <div className="mt-1 flex gap-1.5">
            {!r.metrics.complete && <Badge variant="sea">Week in progress</Badge>}
            <Badge variant="outline">{r.generated_by === "claude" || r.generated_by === "openai" ? "Summary by AI from your numbers" : "Summary from your numbers"}</Badge>
          </div>
        </div>
        <Button size="sm" variant="ghost" loading={busy} onClick={onRefresh}><RefreshCw /> Refresh</Button>
      </div>
      {r.narrative && <p className="rounded-2xl bg-olive-soft/50 p-3 text-sm leading-relaxed">{r.narrative}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([l, v]) => <div key={l} className="rounded-xl bg-surface-2 p-2.5"><p className="text-[11px] text-muted">{l}</p><p className="text-sm font-semibold tabular-nums">{v}</p></div>)}
      </div>
      {m.top_foods.length > 0 && <p className="text-sm"><span className="font-medium">Most eaten:</span> {m.top_foods.map((f) => `${f.name} (${f.count}×)`).join(", ")}</p>}
      <Section title="What went well" items={r.metrics.went_well} />
      <Section title="Worth a look" items={r.metrics.opportunities} />
      <Section title="Ideas for next week" items={r.metrics.next_week} />
    </Card>
  );
}

function Section({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}
