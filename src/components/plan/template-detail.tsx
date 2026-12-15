"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CalendarClock, Heart, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { LineEditor, completeLines, fromEditable, linesReady, toEditable, type EditableLine } from "@/components/meals/meal-sheets";
import { MealIllustration } from "@/components/meals/meal-illustration";
import { api, useApi } from "@/lib/client/api";
import { portion, SLOT_LABEL, SOURCE_LABEL } from "@/lib/client/format";
import { formatTime } from "@/lib/dates";
import type { DayMealDTO } from "@/lib/client/types";
import { kcal } from "@/lib/utils";
import { useMe } from "@/components/app/me-context";
import { ScheduleSheet, scheduleLabel, type PlanScheduleDTO } from "./schedule";

type Line = DayMealDTO["lines"][number];
interface TMeal { id: string; day_of_week: number; slot: string; name: string; scheduled_time: string | null; instructions: string | null; image_url: string | null; lines: Line[]; planned: { kcal: number; protein_g: number } }
interface Template { id: string; name: string; description: string | null; status: string; is_active: boolean; schedule: PlanScheduleDTO; meals: TMeal[] }

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function TemplateDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: t, error, mutate } = useApi<Template>(`/api/templates/${id}`);
  const [edit, setEdit] = useState<TMeal | null>(null);
  const [rename, setRename] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const { me, refresh } = useMe();

  if (error && !t) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!t) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-5">
      <Link href="/plan/templates" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" /> My meal plans</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">{t.name}</h1>
          {t.description && <p className="text-sm text-muted">{t.description}</p>}
          {scheduleLabel(t.schedule, me.today) && <p className="text-sm text-muted">{scheduleLabel(t.schedule, me.today)}</p>}
        </div>
        <div className="flex items-center gap-2">
          {t.schedule?.state === "current" && <Badge>Active</Badge>}
          {t.schedule?.state === "upcoming" && <Badge>Scheduled</Badge>}
          {t.status !== "draft" && (
            <Button size="sm" variant={t.schedule?.state === "current" || t.schedule?.state === "upcoming" ? "outline" : "default"} onClick={() => setScheduling(true)}>
              <CalendarClock /> {t.schedule?.state === "current" || t.schedule?.state === "upcoming" ? "Change schedule" : "Make active"}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setRename(true)}><Pencil /> Rename</Button>
        </div>
      </div>
      <p className="text-xs text-muted">Editing this plan changes upcoming days that you haven&apos;t touched yet. Past days and days you&apos;ve logged keep their own copy.</p>
      {DAYS.map((name, i) => {
        const meals = t.meals.filter((m) => m.day_of_week === i + 1);
        if (!meals.length) return null;
        const total = meals.reduce((a, m) => ({ kcal: a.kcal + m.planned.kcal, p: a.p + m.planned.protein_g }), { kcal: 0, p: 0 });
        return (
          <section key={name} className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-semibold">{name}</h2>
              <span className="text-sm text-muted">{kcal(total.kcal)} kcal · {Math.round(total.p * 10) / 10} g protein</span>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {meals.map((m) => (
                <Card key={m.id} className="flex gap-3 p-4">
                  <MealIllustration lines={m.lines} imageUrl={m.image_url} size={56} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs uppercase tracking-wide text-muted">{SLOT_LABEL[m.slot]} {m.scheduled_time && `· ${formatTime(m.scheduled_time)}`}</p>
                    <p className="font-medium">{m.name}</p>
                    <p className="text-xs text-muted">{kcal(m.planned.kcal)} kcal · {m.planned.protein_g} g protein · {m.lines.length} ingredients</p>
                    <div className="mt-2 flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEdit(m)}><Pencil /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={async () => { try { await api("/api/favorites", { body: { template_meal_id: m.id } }); toast("Saved to favorites."); } catch (e) { toast.error((e as Error).message); } }}><Heart /> Favorite</Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        );
      })}
      {edit && <EditTemplateMeal meal={edit} onClose={() => setEdit(null)} onSaved={() => mutate()} />}
      {scheduling && <ScheduleSheet templateId={t.id} name={t.name} today={me.today} current={t.schedule} onClose={() => setScheduling(false)} onSaved={() => Promise.all([mutate(), refresh()])} />}
      {rename && <RenameSheet t={t} onClose={() => setRename(false)} onSaved={() => mutate()} />}
    </div>
  );
}

function EditTemplateMeal({ meal, onClose, onSaved }: { meal: TMeal; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(meal.name);
  const [time, setTime] = useState(meal.scheduled_time ?? "");
  const [instructions, setInstructions] = useState(meal.instructions ?? "");
  const [lines, setLines] = useState<EditableLine[]>(meal.lines.map(toEditable));
  const [busy, setBusy] = useState(false);
  const parsed = lines.map((l, i) => fromEditable(l, meal.lines.find((x) => x.id === l.id) ?? meal.lines[i]));
  // Lines without calories yet are estimated on save, so only names and amounts are required.
  const valid = Boolean(name.trim()) && linesReady(lines);
  const total = parsed.every(Boolean) ? parsed.reduce((a, l) => ({ kcal: a.kcal + l!.kcal, p: a.p + l!.protein_g }), { kcal: 0, p: 0 }) : null;
  async function save() {
    setBusy(true);
    try {
      const done = await completeLines(lines, setLines, meal.lines);
      if (!done) return;
      await api(`/api/templates/meals/${meal.id}`, { method: "PUT", body: { name: name.trim(), scheduled_time: time || null, instructions: instructions.trim() || null, lines: done.map((l) => { const { id: _id, ...rest } = l as typeof l & { id?: string }; void _id; return rest; }) } });
      toast("Plan updated.");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title="Edit meal in plan" description="Changes apply to this weekly plan." footer={<>{total && <span className="mr-auto text-sm">{kcal(total.kcal)} kcal · {Math.round(total.p * 10) / 10} g protein</span>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!valid} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <LineEditor lines={lines} onChange={setLines} />
        <Field label="Preparation"><Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
        <ul className="space-y-1 text-xs text-muted">
          {meal.lines.map((l) => <li key={l.id}>{l.name}: {portion(l.quantity, l.unit, l.portion_text).main} · {SOURCE_LABEL[l.nutrition_source]}</li>)}
        </ul>
      </div>
    </Sheet>
  );
}

function RenameSheet({ t, onClose, onSaved }: { t: Template; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(t.name);
  const [description, setDescription] = useState(t.description ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title="Rename plan" footer={<Button loading={busy} disabled={!name.trim()} onClick={async () => {
      setBusy(true);
      try { await api(`/api/templates/${t.id}`, { method: "PATCH", body: { name: name.trim(), description: description.trim() || null } }); onSaved(); onClose(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
    }}>Save</Button>}>
      <div className="space-y-4">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}
