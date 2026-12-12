"use client";
import { useState } from "react";
import { LineChart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Bar } from "@/components/ui/progress-ring";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { ComingSoon } from "@/components/app/coming-soon";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { displayToKg, kgToDisplay, weightUnit } from "@/lib/client/format";
import { addDays, formatShortDate } from "@/lib/dates";

interface W { id: string; measured_on: string; weight_kg: number; note: string | null }

/** Rolling 7-day average per measurement date (by calendar days, not entries). */
function rolling(ws: W[]) {
  const asc = [...ws].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  return asc.map((w) => {
    const from = addDays(w.measured_on, -6);
    const win = asc.filter((x) => x.measured_on >= from && x.measured_on <= w.measured_on);
    return { date: w.measured_on, weight: w.weight_kg, avg: win.reduce((a, x) => a + x.weight_kg, 0) / win.length };
  });
}

export function ProgressView() {
  const { me, refresh } = useMe();
  const u = me.profile?.unit_system ?? "us";
  const unit = weightUnit(u);
  const { data, mutate } = useApi<W[]>("/api/weights");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(me.today);
  const [busy, setBusy] = useState(false);

  const series = data ? rolling(data) : [];
  const latestAvg = series.at(-1)?.avg ?? null;
  const start = me.profile?.starting_weight_kg ?? series[0]?.weight ?? null;
  const goal = me.profile?.goal_weight_kg ?? null;
  const lostKg = start != null && latestAvg != null ? start - latestAvg : null;
  const toGo = goal != null && latestAvg != null ? latestAvg - goal : null;
  const pct = start != null && goal != null && lostKg != null && start !== goal ? Math.max(0, Math.min(100, (lostKg / (start - goal)) * 100)) : 0;

  async function add() {
    const v = Number(value.replace(",", "."));
    if (!(v > 0)) return toast.error("Enter your weight");
    setBusy(true);
    try {
      await api("/api/weights", { body: { weight_kg: Math.round(displayToKg(v, u) * 100) / 100, date } });
      setValue("");
      await Promise.all([mutate(), refresh()]);
      toast("Weight saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Progress</p>
        <h1 className="font-display text-3xl font-semibold">Your progress</h1>
        <p className="text-sm text-muted">Daily weight goes up and down. The 7-day average shows the real trend.</p>
      </div>
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label={`Weight (${unit})`}><Input inputMode="decimal" className="w-32" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label="Date"><Input type="date" max={me.today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Button loading={busy} onClick={add}>Record weight</Button>
      </Card>
      {!data ? <Skeleton className="h-48" /> : data.length === 0 ? (
        <EmptyState icon={<LineChart />} title="No weigh-ins yet">Record your weight once a day or a few times a week, ideally at the same time.</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["7-day average", latestAvg != null ? `${kgToDisplay(latestAvg, u)} ${unit}` : "—"],
              ["Starting", start != null ? `${kgToDisplay(start, u)} ${unit}` : "—"],
              [lostKg != null && lostKg < 0 ? "Gained" : "Lost so far", lostKg != null ? `${kgToDisplay(Math.abs(lostKg), u)} ${unit}` : "—"],
              ["To goal", toGo != null ? (toGo <= 0 ? "Reached" : `${kgToDisplay(toGo, u)} ${unit}`) : "Set a goal"],
            ].map(([l, v]) => <Card key={l} className="p-3"><p className="text-[11px] text-muted">{l}</p><p className="font-semibold tabular-nums">{v}</p></Card>)}
          </div>
          {goal != null && <Card className="p-4"><div className="mb-1 flex justify-between text-sm"><span className="text-muted">Progress toward goal</span><span className="font-semibold">{Math.round(pct)}%</span></div><Bar value={pct} max={100} /></Card>}
          <Card className="p-4"><Sparkline series={series} unitSystem={u} /></Card>
          <Card className="divide-y divide-border">
            {[...series].reverse().slice(0, 30).map((s) => (
              <div key={s.date + s.weight} className="flex justify-between px-4 py-2 text-sm">
                <span>{formatShortDate(s.date)}</span>
                <span className="tabular-nums">{kgToDisplay(s.weight, u)} {unit} <span className="text-xs text-muted">· avg {kgToDisplay(s.avg, u)}</span></span>
              </div>
            ))}
          </Card>
        </>
      )}
      <ComingSoon phase="Phase 4" title="Full progress analytics" icon={<LineChart />} items={[
        "Interactive weight charts: week, month, 3, 6 and 12 months", "Waist, body fat, steps, exercise, water and sleep",
        "Planned versus actual calories and protein", "Plan adherence and unplanned meal frequency",
      ]}>Calorie targets never change automatically in response to short-term weight changes.</ComingSoon>
    </div>
  );
}

function Sparkline({ series, unitSystem }: { series: { date: string; weight: number; avg: number }[]; unitSystem: "us" | "metric" }) {
  if (series.length < 2) return <p className="text-sm text-muted">Add another weigh-in to see your trend.</p>;
  const w = 600, h = 140, pad = 10;
  const vals = series.flatMap((s) => [s.weight, s.avg]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => pad + (i / (series.length - 1)) * (w - pad * 2);
  const y = (v: number) => (max === min ? h / 2 : pad + (1 - (v - min) / (max - min)) * (h - pad * 2));
  const path = (k: "weight" | "avg") => series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[k]).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full" role="img" aria-label="Weight trend">
        <path d={path("weight")} fill="none" stroke="var(--border)" strokeWidth={2} />
        {series.map((s, i) => <circle key={i} cx={x(i)} cy={y(s.weight)} r={2.5} fill="var(--muted)" />)}
        <path d={path("avg")} fill="none" stroke="var(--olive)" strokeWidth={3} strokeLinecap="round" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-muted">
        <span>{formatShortDate(series[0].date)}</span>
        <span><span className="text-olive">━</span> 7-day average · <span>●</span> weigh-ins ({kgToDisplay(min, unitSystem)}–{kgToDisplay(max, unitSystem)})</span>
        <span>{formatShortDate(series.at(-1)!.date)}</span>
      </figcaption>
    </figure>
  );
}
