"use client";
import { useRef, useState } from "react";
import { Camera, LineChart as LineIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Bar } from "@/components/ui/progress-ring";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { displayToKg, kgToDisplay, weightUnit } from "@/lib/client/format";
import { RANGES, type Range } from "@/lib/progress/analytics";
import { cn } from "@/lib/utils";
import { AdherenceChart, CaloriesChart, ProteinChart, shortDate, SmallLine, WeeklyChangeChart, WeightChart } from "./charts";

interface Analytics {
  range: Range; from: string; to: string; bucket: "day" | "week";
  weight: {
    series: { date: string; kg: number; avg: number }[];
    weekly: { week: string; avg: number; change: number | null }[];
    summary: { latest_avg: number | null; start_kg: number | null; lost_kg: number | null; to_goal_kg: number | null; progress_pct: number | null; change_in_range_kg: number | null; weekly_rate_kg: number | null };
    goal_kg: number | null;
  };
  nutrition: {
    summary: { days_logged: number; days_total: number; avg_kcal: number | null; avg_protein_g: number | null; avg_target_kcal: number | null; adherence_pct: number | null; meals_followed: number; meals_planned: number; unplanned: number; days_protein_met: number };
    series: { key: string; eaten_kcal: number | null; planned_kcal: number | null; target_kcal: number | null; protein_g: number | null; protein_min_g: number | null; protein_max_g: number | null; adherence_pct: number | null; unplanned: number }[];
  };
  activity: { key: string; steps: number | null; exercise_minutes: number | null; water_ml: number | null; sleep_hours: number | null }[];
  body: { date: string; waist_cm: number | null; body_fat_pct: number | null }[];
}

export function ProgressView() {
  const { me, refresh } = useMe();
  const u = me.profile?.unit_system ?? "us";
  const unit = weightUnit(u);
  const [range, setRange] = useState<Range>("month");
  const { data, mutate } = useApi<Analytics>(`/api/progress?range=${range}`);
  const [value, setValue] = useState("");
  const [date, setDate] = useState(me.today);
  const [busy, setBusy] = useState(false);
  const w = (kg: number | null) => (kg == null ? null : kgToDisplay(kg, u));

  async function addWeight() {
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

  const s = data?.weight.summary;
  const ns = data?.nutrition.summary;
  const weightSeries = data?.weight.series.map((p) => ({ date: p.date, kg: w(p.kg)!, avg: w(p.avg)! })) ?? [];
  const weekly = data?.weight.weekly.map((x) => ({ week: x.week, change: x.change == null ? null : w(Math.abs(x.change))! * Math.sign(x.change) })) ?? [];
  const act = data?.activity ?? [];
  const has = (k: keyof Analytics["activity"][number]) => act.some((a) => a[k] != null);
  const waterUnit = u === "us" ? "fl oz" : "ml";
  const actRows = act.map((a) => ({ ...a, water: a.water_ml == null ? null : u === "us" ? Math.round(a.water_ml / 29.5735) : a.water_ml }));
  const body = (data?.body ?? []).map((b) => ({ key: b.date, waist: b.waist_cm == null ? null : u === "us" ? Math.round((b.waist_cm / 2.54) * 10) / 10 : b.waist_cm, body_fat: b.body_fat_pct }));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Progress</p>
        <h1 className="font-display text-3xl font-semibold">Your progress</h1>
        <p className="text-sm text-muted">The long-term trend matters more than any single day. Targets never change automatically.</p>
      </div>

      <div className="flex gap-1 rounded-full bg-surface-2 p-1" role="tablist" aria-label="Time range">
        {RANGES.map((r) => (
          <button key={r.id} role="tab" aria-selected={range === r.id} onClick={() => setRange(r.id)} className={cn("flex-1 rounded-full px-2 py-1.5 text-sm font-medium", range === r.id ? "bg-surface shadow-sm" : "text-muted")}>{r.label}</button>
        ))}
      </div>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label={`Weight (${unit})`}><Input inputMode="decimal" className="w-32" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label="Date"><Input type="date" max={me.today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Button loading={busy} onClick={addWeight}>Record weight</Button>
      </Card>

      {!data ? <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-60" /></div> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["7-day average", s?.latest_avg != null ? `${w(s.latest_avg)} ${unit}` : "—"],
              [s?.lost_kg != null && s.lost_kg < 0 ? "Gained since start" : "Lost since start", s?.lost_kg != null ? `${w(Math.abs(s.lost_kg))} ${unit}` : "—"],
              ["To goal", s?.to_goal_kg != null ? (s.to_goal_kg <= 0 ? "Reached" : `${w(s.to_goal_kg)} ${unit}`) : "Set a goal"],
              ["Pace in this range", s?.weekly_rate_kg != null ? `${s.weekly_rate_kg > 0 ? "+" : s.weekly_rate_kg < 0 ? "−" : ""}${w(Math.abs(s.weekly_rate_kg))} ${unit}/wk` : "—"],
              ["Avg calories", ns?.avg_kcal != null ? `${ns.avg_kcal.toLocaleString()} kcal` : "—"],
              ["Avg protein", ns?.avg_protein_g != null ? `${ns.avg_protein_g} g` : "—"],
              ["Plan adherence", ns?.adherence_pct != null ? `${ns.adherence_pct}%` : "—"],
              ["Unplanned entries", ns ? String(ns.unplanned) : "—"],
            ].map(([l, v]) => <Card key={l} className="p-3"><p className="text-[11px] text-muted">{l}</p><p className="font-semibold tabular-nums">{v}</p></Card>)}
          </div>
          {s?.progress_pct != null && <Card className="p-4"><div className="mb-1 flex justify-between text-sm"><span className="text-muted">Progress toward goal</span><span className="font-semibold">{s.progress_pct}%</span></div><Bar value={s.progress_pct} max={100} /></Card>}
          {ns && <p className="text-xs text-muted">Averages use the {ns.days_logged} day{ns.days_logged === 1 ? "" : "s"} with food logged in this range ({shortDate(data.from)} – {shortDate(data.to)}); days without logs aren&apos;t counted as zero.</p>}

          {weightSeries.length >= 2 ? <WeightChart data={weightSeries} goal={w(data.weight.goal_kg)} unit={unit} /> : (
            <EmptyState icon={<LineIcon />} title="Not enough weigh-ins yet">Two or more weigh-ins in this range draw your trend. A few a week, at the same time of day, works well.</EmptyState>
          )}
          {weekly.filter((x) => x.change != null).length >= 1 && <WeeklyChangeChart data={weekly} unit={unit} />}
          {data.nutrition.series.length > 0 ? (
            <>
              <CaloriesChart data={data.nutrition.series} byWeek={data.bucket === "week"} />
              <ProteinChart data={data.nutrition.series} />
              <AdherenceChart data={data.nutrition.series} />
            </>
          ) : <EmptyState icon={<LineIcon />} title="No tracked days in this range">Mark meals as eaten on Today and your calories, protein and adherence will appear here.</EmptyState>}
          {has("steps") && <SmallLine title="Steps" data={actRows} dataKey="steps" unit="steps" bars />}
          {has("exercise_minutes") && <SmallLine title="Exercise" data={actRows} dataKey="exercise_minutes" unit="min" bars color="var(--olive)" />}
          {has("water_ml") && <SmallLine title="Water" data={actRows} dataKey="water" unit={waterUnit} bars />}
          {has("sleep_hours") && <SmallLine title="Sleep" data={actRows} dataKey="sleep_hours" unit="h" />}
          {body.some((b) => b.waist != null) && <SmallLine title="Waist" data={body} dataKey="waist" unit={u === "us" ? "in" : "cm"} color="var(--olive)" />}
          {body.some((b) => b.body_fat != null) && <SmallLine title="Body fat" data={body} dataKey="body_fat" unit="%" color="var(--terracotta)" />}
        </>
      )}

      <CheckIn onSaved={() => mutate()} />
      <Photos />
    </div>
  );
}

interface CheckInData { date: string; steps: number | null; exercise_minutes: number | null; exercise_description: string | null; water_ml: number | null; sleep_hours: number | null; notes: string | null; waist_cm: number | null; body_fat_pct: number | null }

function CheckIn({ onSaved }: { onSaved: () => void }) {
  const { me } = useMe();
  const u = me.profile?.unit_system ?? "us";
  const [date, setDate] = useState(me.today);
  const { data, mutate } = useApi<CheckInData>(`/api/progress/checkin?date=${date}`);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (data && loadedFor !== data.date) {
    setLoadedFor(data.date);
    const s = (v: number | null | undefined) => (v == null ? "" : String(v));
    setForm({
      steps: s(data.steps), exercise_minutes: s(data.exercise_minutes), exercise_description: data.exercise_description ?? "",
      water: s(data.water_ml == null ? null : u === "us" ? Math.round(data.water_ml / 29.5735) : data.water_ml),
      sleep_hours: s(data.sleep_hours), notes: data.notes ?? "",
      waist: s(data.waist_cm == null ? null : u === "us" ? Math.round((data.waist_cm / 2.54) * 10) / 10 : data.waist_cm), body_fat_pct: s(data.body_fat_pct),
    });
  }
  const f = form ?? {};
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...f, [k]: e.target.value });
  const num = (v: string | undefined) => (v == null || v.trim() === "" ? null : Number(v.replace(",", ".")));

  async function save() {
    const water = num(f.water), waist = num(f.waist);
    const payload = {
      date, steps: num(f.steps) == null ? null : Math.round(num(f.steps)!), exercise_minutes: num(f.exercise_minutes) == null ? null : Math.round(num(f.exercise_minutes)!),
      exercise_description: f.exercise_description?.trim() || null,
      water_ml: water == null ? null : Math.round(u === "us" ? water * 29.5735 : water),
      sleep_hours: num(f.sleep_hours), notes: f.notes?.trim() || null,
      waist_cm: waist == null ? null : Math.round((u === "us" ? waist * 2.54 : waist) * 10) / 10, body_fat_pct: num(f.body_fat_pct),
    };
    if (Object.entries(payload).some(([k, v]) => k !== "date" && typeof v === "number" && !Number.isFinite(v))) return toast.error("Check the numbers");
    setBusy(true);
    try {
      await mutate(await api<CheckInData>("/api/progress/checkin", { method: "PUT", body: payload }), { revalidate: false });
      setLoadedFor(null);
      onSaved();
      toast("Check-in saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">Daily check-in</h2>
          <p className="text-xs text-muted">All optional. Fill in whatever you track.</p>
        </div>
        <Input type="date" aria-label="Check-in date" className="w-auto" max={me.today} value={date} onChange={(e) => { setDate(e.target.value); setForm(null); }} />
      </div>
      {!form ? <Skeleton className="h-40" /> : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Steps"><Input inputMode="numeric" value={f.steps} onChange={set("steps")} /></Field>
          <Field label="Exercise (min)"><Input inputMode="numeric" value={f.exercise_minutes} onChange={set("exercise_minutes")} /></Field>
          <Field label="Exercise type" className="col-span-2"><Input value={f.exercise_description} onChange={set("exercise_description")} placeholder="e.g. walk, strength, swim" /></Field>
          <Field label={`Water (${u === "us" ? "fl oz" : "ml"})`}><Input inputMode="decimal" value={f.water} onChange={set("water")} /></Field>
          <Field label="Sleep (hours)"><Input inputMode="decimal" value={f.sleep_hours} onChange={set("sleep_hours")} /></Field>
          <Field label={`Waist (${u === "us" ? "in" : "cm"})`}><Input inputMode="decimal" value={f.waist} onChange={set("waist")} /></Field>
          <Field label="Body fat (%)"><Input inputMode="decimal" value={f.body_fat_pct} onChange={set("body_fat_pct")} /></Field>
          <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes} onChange={set("notes")} placeholder="How you felt, sleep, stress, anything useful" /></Field>
          <Button className="col-span-2" loading={busy} onClick={save}>Save check-in</Button>
        </div>
      )}
    </Card>
  );
}

function Photos() {
  const { me } = useMe();
  const { data, mutate } = useApi<{ available: boolean; photos: { date: string; url: string }[] }>("/api/progress/photos");
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  async function upload(file: File) {
    const form = new FormData();
    form.set("file", file);
    form.set("date", me.today);
    setBusy(true);
    try {
      await api("/api/progress/photos", { form });
      await mutate();
      toast("Photo saved privately.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">Progress photos</h2>
          <p className="text-xs text-muted">Private to you. Stored in your own folder and shown with links that expire after an hour.</p>
        </div>
        {data.available && <Button size="sm" variant="outline" loading={busy} onClick={() => ref.current?.click()}><Camera /> Add photo</Button>}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
      {!data.available ? <p className="text-sm text-muted">Photo storage isn&apos;t configured on this server yet.</p> : data.photos.length === 0 ? <p className="text-sm text-muted">No photos yet.</p> : (
        <div className="grid grid-cols-3 gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {data.photos.map((p) => <figure key={p.date}><img src={p.url} alt={`Progress photo, ${shortDate(p.date)}`} className="aspect-[3/4] w-full rounded-xl object-cover" /><figcaption className="mt-1 text-center text-[11px] text-muted">{shortDate(p.date)}</figcaption></figure>)}
        </div>
      )}
    </Card>
  );
}
