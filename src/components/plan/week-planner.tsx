"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeftRight, CalendarDays, ChevronLeft, ChevronRight, Copy, Heart, MoveRight, Plus, Settings2, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import type { DayDTO, DayMealDTO } from "@/lib/client/types";
import { SLOT_LABEL, STATUS_LABEL } from "@/lib/client/format";
import { addDays, formatShortDate, weekDates, weekStart } from "@/lib/dates";
import { cn, kcal } from "@/lib/utils";

interface Week { start: string; end: string; days: DayDTO[] }
interface Favorite { id: string; name: string; slot: string | null; ingredients: DayMealDTO["lines"]; kcal: number; protein_g: number; instructions: string | null }

const STATUS_DOT: Record<string, string> = {
  planned: "bg-border", completed: "bg-olive", partial: "bg-sea", modified: "bg-sea", replaced: "bg-muted", skipped: "bg-terracotta",
};

export function WeekPlanner() {
  const { me } = useMe();
  const [start, setStart] = useState(weekStart(me.today));
  const { data: week, error, mutate, isLoading } = useApi<Week>(`/api/week/${start}`);
  const [selected, setSelected] = useState<{ date: string; meal: DayMealDTO } | null>(null);
  const [addTo, setAddTo] = useState<string | null>(null);

  const totals = week?.days.reduce(
    (a, d) => ({ planned: a.planned + d.summary.planned.kcal, actual: a.actual + d.summary.consumed.kcal, pp: a.pp + d.summary.planned.protein_g, ap: a.ap + d.summary.consumed.protein_g }),
    { planned: 0, actual: 0, pp: 0, ap: 0 },
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Weekly meal plan</p>
          <h1 className="font-display text-3xl font-semibold">{formatShortDate(start)} – {formatShortDate(addDays(start, 6))}</h1>
          {me.active_template && <p className="text-sm text-muted">Active plan: {me.active_template.name}{me.active_template.starts_on && me.active_template.starts_on > me.today ? ` (starts ${formatShortDate(me.active_template.starts_on)})` : ""}{me.active_template.repeats_weekly === false ? ", one week only" : ""}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}><ChevronLeft /></Button>
          {start !== weekStart(me.today) && <Button variant="secondary" size="sm" onClick={() => setStart(weekStart(me.today))}>This week</Button>}
          <Button variant="ghost" size="icon-sm" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}><ChevronRight /></Button>
          <Button variant="outline" size="sm" asChild><Link href="/plan/templates"><Settings2 /> Manage plans</Link></Button>
        </div>
      </div>

      {totals && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["Planned", `${kcal(totals.planned)} kcal`], ["Eaten", `${kcal(totals.actual)} kcal`], ["Planned protein", `${Math.round(totals.pp)} g`], ["Protein eaten", `${Math.round(totals.ap)} g`]].map(([l, v]) => (
            <div key={l} className="rounded-2xl border border-border bg-surface px-3 py-2"><p className="text-[11px] text-muted">{l}</p><p className="font-semibold tabular-nums">{v}</p></div>
          ))}
        </div>
      )}

      {error && !week ? <ErrorState error={error} onRetry={() => mutate()} /> : isLoading && !week ? (
        <div className="grid gap-3 lg:grid-cols-7">{weekDates(start).map((d) => <Skeleton key={d} className="h-64" />)}</div>
      ) : !me.active_template && week?.days.every((d) => d.meals.length === 0) ? (
        <EmptyState icon={<Upload />} title="No meal plan yet" action={<div className="flex gap-2"><Button asChild><Link href="/import">Import a plan</Link></Button><Button variant="outline" asChild><Link href="/plan/templates">Choose a plan</Link></Button></div>}>
          Import your weekly plan or pick the sample plan. You can also add meals to individual days.
        </EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-7">
          {week?.days.map((d) => (
            <Card key={d.date} className={cn("flex flex-col p-3", d.date === me.today && "ring-2 ring-olive/50")}>
              <Link href={`/today?date=${d.date}`} className="flex items-baseline justify-between gap-2 rounded-lg px-1 hover:bg-surface-2">
                <span className="font-semibold">{formatShortDate(d.date)}</span>
                {d.date === me.today && <Badge>Today</Badge>}
              </Link>
              <div className="mt-2 grid grid-cols-2 gap-1 px-1 text-[11px] text-muted">
                <span>Plan {kcal(d.summary.planned.kcal)}</span>
                <span className="text-right">Ate {kcal(d.summary.consumed.kcal)}</span>
                <span>{Math.round(d.summary.planned.protein_g)} g P</span>
                <span className="text-right">{Math.round(d.summary.consumed.protein_g)} g P</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-olive" style={{ width: `${d.summary.completion_pct}%` }} /></div>
              <ul className="mt-3 flex-1 space-y-1.5">
                {d.meals.filter((m) => m.status !== "replaced").map((m) => (
                  <li key={m.id}>
                    <button onClick={() => setSelected({ date: d.date, meal: m })} className="w-full rounded-xl border border-border/70 bg-surface-2/40 px-2.5 py-2 text-left hover:border-olive/50">
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                        <span className={cn("size-1.5 rounded-full", STATUS_DOT[m.status])} />{SLOT_LABEL[m.slot]}
                      </span>
                      <span className="line-clamp-2 text-xs font-medium">{m.name}</span>
                      <span className="text-[11px] text-muted">{kcal(m.log?.kcal ?? m.planned.kcal)} kcal · {m.log?.protein_g ?? m.planned.protein_g} g</span>
                    </button>
                  </li>
                ))}
                {d.unplanned.map((l) => (
                  <li key={l.id} className="rounded-xl border border-dashed border-border px-2.5 py-1.5 text-[11px] text-muted">+ {l.description} · {kcal(l.kcal)} kcal</li>
                ))}
              </ul>
              {(d.date >= me.today || d.plan_id) && (
                <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setAddTo(d.date)}><Plus /> Add meal</Button>
              )}
            </Card>
          ))}
        </div>
      )}
      <p className="flex items-center gap-1.5 text-xs text-muted"><CalendarDays className="size-3" /> Tap a meal to move, swap, duplicate or save it. Changes apply to that week only; your saved plan stays the same.</p>

      {selected && week && <MealActions week={week} sel={selected} onClose={() => setSelected(null)} onChanged={() => mutate()} />}
      {addTo && <AddMeal date={addTo} onClose={() => setAddTo(null)} onAdded={() => mutate()} />}
    </div>
  );
}

function MealActions({ week, sel, onClose, onChanged }: { week: Week; sel: { date: string; meal: DayMealDTO }; onClose: () => void; onChanged: () => void }) {
  const { me } = useMe();
  const [busy, setBusy] = useState(false);
  const [moveTo, setMoveTo] = useState(sel.date);
  const [moveSlot, setMoveSlot] = useState<string>(sel.meal.slot);
  const [swapWith, setSwapWith] = useState("");
  const [copyTo, setCopyTo] = useState(sel.date);
  const planned = sel.meal.status === "planned";
  const futureDays = week.days.filter((d) => d.date >= me.today);
  const swapOptions = futureDays.flatMap((d) => d.meals.filter((m) => m.status === "planned" && m.id !== sel.meal.id).map((m) => ({ d, m })));
  const editable = sel.date >= me.today;

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try {
      await fn();
      toast(msg);
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't do that");
    } finally {
      setBusy(false);
    }
  }
  const lines = sel.meal.lines.map(({ id: _id, ...l }) => ({ ...l, grocery_category: l.grocery_category ?? "other" })); // eslint-disable-line @typescript-eslint/no-unused-vars

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={sel.meal.name} description={`${SLOT_LABEL[sel.meal.slot]} · ${formatShortDate(sel.date)} · ${kcal(sel.meal.planned.kcal)} kcal · ${sel.meal.planned.protein_g} g protein · ${STATUS_LABEL[sel.meal.status]}`}>
      <div className="space-y-6">
        <Button variant="secondary" asChild><Link href={`/today?date=${sel.date}`}>Open this day</Link></Button>
        {planned && editable && (
          <>
            <section className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-medium"><MoveRight className="size-4" /> Move to another day</p>
              <div className="grid grid-cols-2 gap-2">
                <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Day">{futureDays.map((d) => <option key={d.date} value={d.date}>{formatShortDate(d.date)}</option>)}</Select>
                <Select value={moveSlot} onChange={(e) => setMoveSlot(e.target.value)} aria-label="Meal">{["breakfast", "lunch", "snack", "dinner", "extra"].map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}</Select>
              </div>
              <Button size="sm" loading={busy} disabled={moveTo === sel.date && moveSlot === sel.meal.slot} onClick={() => run(() => api("/api/week/move", { body: { from_date: sel.date, to_date: moveTo, meal_id: sel.meal.id, to_slot: moveSlot } }), "Meal moved.")}>Move</Button>
            </section>
            <section className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-medium"><ArrowLeftRight className="size-4" /> Swap with another meal</p>
              <Select value={swapWith} onChange={(e) => setSwapWith(e.target.value)} aria-label="Swap with">
                <option value="">Choose a meal…</option>
                {swapOptions.map(({ d, m }) => <option key={m.id} value={`${d.date}|${m.id}`}>{formatShortDate(d.date)} · {SLOT_LABEL[m.slot]}: {m.name}</option>)}
              </Select>
              <Button size="sm" loading={busy} disabled={!swapWith} onClick={() => {
                const [date, id] = swapWith.split("|");
                return run(() => api("/api/week/swap", { body: { a: { date: sel.date, meal_id: sel.meal.id }, b: { date, meal_id: id } } }), "Meals swapped.");
              }}>Swap</Button>
            </section>
          </>
        )}
        <section className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-medium"><Copy className="size-4" /> Duplicate to a day</p>
          <Select value={copyTo} onChange={(e) => setCopyTo(e.target.value)} aria-label="Duplicate to">{futureDays.map((d) => <option key={d.date} value={d.date}>{formatShortDate(d.date)}</option>)}</Select>
          <Button size="sm" variant="outline" loading={busy} disabled={!futureDays.length} onClick={() => run(() => api(`/api/day/${copyTo}/meals`, { body: { name: sel.meal.name, slot: sel.meal.slot, scheduled_time: sel.meal.scheduled_time, instructions: sel.meal.instructions ?? null, lines } }), "Meal duplicated.")}>Duplicate</Button>
        </section>
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button size="sm" variant="ghost" onClick={() => run(() => api("/api/favorites", { body: { daily_meal_id: sel.meal.id } }), "Saved to favorites.")}><Heart /> Save favorite</Button>
          {planned && editable && (sel.meal.origin === "manual" || sel.meal.origin === "moved") && (
            <Button size="sm" variant="ghost" className="text-terracotta" onClick={() => run(() => api(`/api/day/${sel.date}/meals/${sel.meal.id}`, { method: "DELETE" }), "Meal removed.")}><Trash2 /> Remove</Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function AddMeal({ date, onClose, onAdded }: { date: string; onClose: () => void; onAdded: () => void }) {
  const { data: favorites } = useApi<Favorite[]>("/api/favorites");
  const [busy, setBusy] = useState(false);
  const [slot, setSlot] = useState("snack");
  async function add(f: Favorite) {
    setBusy(true);
    try {
      await api(`/api/day/${date}/meals`, { body: { name: f.name, slot, scheduled_time: null, instructions: f.instructions, lines: f.ingredients } });
      toast(`Added ${f.name}.`);
      onAdded();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add meal");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={`Add a meal to ${formatShortDate(date)}`} description="Pick one of your favorite meals.">
      <Field label="As" className="mb-4">
        <Select value={slot} onChange={(e) => setSlot(e.target.value)}>{["breakfast", "lunch", "snack", "dinner", "extra"].map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}</Select>
      </Field>
      {favorites?.length === 0 && <p className="text-sm text-muted">No favorites yet. Save a meal from Today or this planner first.</p>}
      <ul className="space-y-2">
        {favorites?.map((f) => (
          <li key={f.id}>
            <button disabled={busy} onClick={() => add(f)} className="flex w-full items-center justify-between rounded-2xl border border-border p-3 text-left hover:bg-surface-2">
              <span className="text-sm font-medium">{f.name}</span>
              <span className="text-xs text-muted">{kcal(f.kcal)} kcal · {f.protein_g} g</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
