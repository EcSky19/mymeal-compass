"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ClipboardPaste, FileUp, Info, PencilLine, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ScheduleFields } from "@/components/plan/schedule";
import { formatShortDate } from "@/lib/dates";
import { useMe } from "@/components/app/me-context";
import { LineEditor, fromEditable, toEditable, type EditableLine } from "@/components/meals/meal-sheets";
import { api } from "@/lib/client/api";
import type { ExtractedMeal, ExtractedPlan, PlanValidation } from "@/lib/client/types";
import { SLOT_LABEL, SOURCE_LABEL } from "@/lib/client/format";
import { validatePlan } from "@/lib/nutrition/validate";
import { cn, kcal } from "@/lib/utils";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface ImportResult { id: string; plan: ExtractedPlan; validation: PlanValidation; extractor: string; unparsed: string[] }

export function ImportFlow() {
  const { me } = useMe();
  const [tab, setTab] = useState<"file" | "text" | "manual">("file");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) return toast.error("Files must be 10 MB or smaller.");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      setResult(await api<ImportResult>("/api/imports", { form }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  async function paste() {
    setBusy(true);
    try {
      setResult(await api<ImportResult>("/api/imports", { body: { text } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  function manual() {
    const t = me.preferences?.meal_times ?? {};
    setResult({
      id: "",
      extractor: "manual",
      unparsed: [],
      validation: validatePlan({ name: "My meal plan", notes: [], days: [], meals: [] }),
      plan: {
        name: "My meal plan", description: null, notes: [], days: [],
        meals: (["breakfast", "lunch", "snack", "dinner"] as const).map((slot) => ({
          day_of_week: 1, slot, name: SLOT_LABEL[slot], scheduled_time: t[slot] ?? null, instructions: null, image_url: null, stated_kcal: null, stated_protein_g: null,
          ingredients: [{ name: "", quantity: 1, unit: "serving", portion_text: null, grams: null, kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, nutrition_source: "user", confidence: "medium", grocery_category: "other" }],
        })),
      },
    });
  }

  if (result) return <Review initial={result} onCancel={() => setResult(null)} />;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Meal plan import</p>
        <h1 className="font-display text-3xl font-semibold">Import your meal plan</h1>
        <p className="text-sm text-muted">We&apos;ll pull out each day, meal, ingredient, portion and nutrition value. You review everything before it&apos;s used.</p>
        <p className="mt-1 text-sm">No plan yet? <Link href="/plan/library" className="font-medium text-olive underline-offset-2 hover:underline">Create one for me</Link> from your targets and preferences.</p>
      </div>
      <div className="flex gap-1 rounded-full bg-surface-2 p-1 text-sm">
        {([["file", FileUp, "Upload a file"], ["text", ClipboardPaste, "Paste text"], ["manual", PencilLine, "Enter manually"]] as const).map(([id, Icon, label]) => (
          <button key={id} onClick={() => setTab(id)} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 font-medium", tab === id ? "bg-surface shadow-sm" : "text-muted")}>
            <Icon className="size-4" /> <span className="hidden sm:inline">{label}</span><span className="sm:hidden">{label.split(" ")[0]}</span>
          </button>
        ))}
      </div>
      {tab === "file" && (
        <Card
          className={cn("flex flex-col items-center gap-3 border-2 border-dashed p-10 text-center transition-colors", drag && "border-olive bg-olive-soft/40")}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
        >
          <FileUp className="size-8 text-olive" />
          <p className="font-medium">Drop your meal plan here</p>
          <p className="text-sm text-muted">PDF, Word (.docx), Excel (.xlsx), image, or text file · up to 10 MB</p>
          <input ref={fileRef} type="file" className="hidden" accept=".pdf,.docx,.xlsx,.csv,.txt,.md,image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
          <Button loading={busy} onClick={() => fileRef.current?.click()}>{busy ? "Reading your plan…" : "Choose a file"}</Button>
          {!me.features.ai && <p className="max-w-sm text-xs text-muted">AI extraction isn&apos;t configured on this server, so files need a clear table layout (ingredient, portion, kcal, protein). Images need AI.</p>}
        </Card>
      )}
      {tab === "text" && (
        <Card className="space-y-3 p-5">
          <Textarea className="min-h-64 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Monday\nBreakfast: Greek yogurt bowl\n- 1 cup Greek yogurt (170 kcal, 23 g protein)\n- 1/2 cup blueberries (42 kcal, 0.5 g protein)\nLunch: …"} />
          <Button loading={busy} disabled={text.trim().length < 20} onClick={paste}>Read my plan</Button>
        </Card>
      )}
      {tab === "manual" && (
        <Card className="space-y-3 p-5">
          <p className="text-sm text-muted">Start with an empty week and add meals and ingredients yourself.</p>
          <Button onClick={manual}>Start a new plan</Button>
        </Card>
      )}
    </div>
  );
}

export function Review({ initial, onCancel }: { initial: ImportResult; onCancel: () => void }) {
  const { me, refresh } = useMe();
  const router = useRouter();
  const [plan, setPlan] = useState<ExtractedPlan>(initial.plan);
  const [activate, setActivate] = useState(true);
  const [startsOn, setStartsOn] = useState(me.today);
  const [repeats, setRepeats] = useState(true);
  const [busy, setBusy] = useState(false);
  const [openDay, setOpenDay] = useState<number | null>(1);
  const validation = useMemo(() => validatePlan(plan, me.targets), [plan, me.targets]);
  const warnings = validation.issues.filter((i) => i.severity !== "info");
  const blocking = plan.meals.length === 0 || plan.meals.some((m) => m.ingredients.length === 0 || m.ingredients.some((i) => !i.name.trim()));

  const setMeal = (idx: number, m: ExtractedMeal | null) => setPlan((p) => ({ ...p, meals: m ? p.meals.map((x, i) => (i === idx ? m : x)) : p.meals.filter((_, i) => i !== idx) }));

  async function approve() {
    setBusy(true);
    try {
      await api("/api/imports/approve", { body: { import_id: initial.id || null, plan, activate, starts_on: startsOn, repeats_weekly: repeats } });
      await refresh();
      toast(!activate ? "Plan saved." : startsOn === me.today ? "Plan approved and active." : `Plan approved. It starts ${formatShortDate(startsOn)}.`);
      router.push(activate ? "/today" : "/plan/templates");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the plan");
    } finally {
      setBusy(false);
    }
  }
  async function discard() {
    if (initial.id) await api(`/api/imports/${initial.id}`, { method: "DELETE" }).catch(() => {});
    onCancel();
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Review before activating</p>
        <Input className="mt-1 h-12 font-display text-xl font-semibold md:text-2xl" value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} aria-label="Plan name" />
        <p className="mt-1 text-xs text-muted">
          Read by {initial.extractor === "claude" || initial.extractor === "openai" ? "AI (Claude)" : initial.extractor === "manual" ? "you" : initial.extractor === "generator" ? "the plan generator (USDA reference values)" : initial.extractor === "claude-generator" || initial.extractor === "openai-generator" ? "AI, re-checked against USDA reference values" : "our table reader"} · {validation.imported_line_count} values from your document · {validation.estimated_line_count} estimated or entered
        </p>
      </div>

      <Card className="p-5">
        <div className="flex items-center gap-2">
          {warnings.length === 0 ? <CheckCircle2 className="size-5 text-olive" /> : <AlertTriangle className="size-5 text-terracotta" />}
          <h2 className="font-semibold">{warnings.length === 0 ? "All totals check out" : `${warnings.length} thing${warnings.length === 1 ? "" : "s"} to check`}</h2>
        </div>
        <p className="mt-1 text-sm text-muted">We re-added every ingredient ourselves and compared it with the totals printed in your document. Average: {kcal(validation.average_kcal)} kcal and {validation.average_protein_g} g protein a day.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1">Day</th><th>Meals</th><th className="text-right">kcal (calculated)</th><th className="text-right">In document</th><th className="text-right">Protein</th><th className="text-right">In document</th></tr></thead>
            <tbody className="divide-y divide-border">
              {validation.days.map((d) => {
                const kOff = d.stated_kcal != null && Math.abs(d.kcal - d.stated_kcal) > 5;
                const pOff = d.stated_protein_g != null && Math.abs(d.protein_g - d.stated_protein_g) > 1;
                return (
                  <tr key={d.day_of_week}>
                    <td className="py-1.5">{DAYS[d.day_of_week - 1]}</td>
                    <td>{d.meal_count}</td>
                    <td className="text-right tabular-nums">{kcal(d.kcal)}</td>
                    <td className={cn("text-right tabular-nums", kOff ? "text-terracotta" : "text-muted")}>{d.stated_kcal != null ? kcal(d.stated_kcal) : "—"}</td>
                    <td className="text-right tabular-nums">{d.protein_g} g</td>
                    <td className={cn("text-right tabular-nums", pOff ? "text-terracotta" : "text-muted")}>{d.stated_protein_g != null ? `${d.stated_protein_g} g` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {validation.issues.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {validation.issues.map((i, k) => (
              <li key={k} className={cn("flex items-start gap-2 text-sm", i.severity === "info" ? "text-muted" : "text-terracotta")}>
                {i.severity === "info" ? <Info className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}{i.message}
              </li>
            ))}
          </ul>
        )}
        {initial.unparsed.length > 0 && (
          <details className="mt-3 text-xs text-muted"><summary className="cursor-pointer">{initial.unparsed.length} lines we couldn&apos;t read</summary><pre className="mt-2 whitespace-pre-wrap">{initial.unparsed.join("\n")}</pre></details>
        )}
      </Card>

      {plan.notes.length > 0 && (
        <Card className="p-5">
          <h2 className="font-semibold">Notes from your plan</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">{plan.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </Card>
      )}

      {DAYS.map((name, di) => {
        const day = di + 1;
        const meals = plan.meals.map((m, i) => ({ m, i })).filter(({ m }) => m.day_of_week === day);
        const total = meals.reduce((a, { m }) => a + m.ingredients.reduce((s, x) => s + x.kcal, 0), 0);
        const open = openDay === day;
        return (
          <Card key={name} className="overflow-hidden">
            <button className="flex w-full items-center justify-between px-5 py-4 text-left" onClick={() => setOpenDay(open ? null : day)} aria-expanded={open}>
              <span className="font-display text-lg font-semibold">{name}</span>
              <span className="flex items-center gap-3 text-sm text-muted">{meals.length} meals · {kcal(total)} kcal <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} /></span>
            </button>
            {open && (
              <div className="space-y-3 border-t border-border px-5 py-4">
                {meals.map(({ m, i }) => <MealEditor key={i} meal={m} onChange={(nm) => setMeal(i, nm)} />)}
                <Button variant="outline" size="sm" onClick={() => setPlan((p) => ({ ...p, meals: [...p.meals, { day_of_week: day, slot: "snack", name: "New meal", scheduled_time: null, instructions: null, image_url: null, stated_kcal: null, stated_protein_g: null, ingredients: [{ name: "", quantity: 1, unit: "serving", portion_text: null, grams: null, kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, nutrition_source: "user", confidence: "medium", grocery_category: "other" }] }] }))}>
                  <Plus /> Add meal to {name}
                </Button>
              </div>
            )}
          </Card>
        );
      })}

      <Card className="sticky bottom-20 z-20 flex flex-wrap items-center gap-3 p-4 md:bottom-4">
        <label className="mr-auto flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--olive)]" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
          Make this my active plan{me.active_template ? ` (replaces ${me.active_template.name})` : ""}
        </label>
        {activate && (
          <div className="order-first w-full">
            <ScheduleFields today={me.today} startsOn={startsOn} onStartsOn={setStartsOn} repeats={repeats} onRepeats={setRepeats} />
          </div>
        )}
        <Button variant="ghost" onClick={discard}>Discard</Button>
        <Button loading={busy} disabled={blocking || !plan.name.trim()} onClick={approve}>Approve plan</Button>
      </Card>
    </div>
  );
}

function MealEditor({ meal, onChange }: { meal: ExtractedMeal; onChange: (m: ExtractedMeal | null) => void }) {
  const [editing, setEditing] = useState(false);
  const total = meal.ingredients.reduce((a, i) => ({ kcal: a.kcal + i.kcal, p: a.p + i.protein_g }), { kcal: 0, p: 0 });
  const lines: EditableLine[] = meal.ingredients.map((i) => toEditable(i as never));
  const setLines = (ls: EditableLine[]) => {
    onChange({
      ...meal,
      stated_kcal: meal.stated_kcal,
      ingredients: ls.map((l, k) => {
        const orig = meal.ingredients[k];
        const parsed = fromEditable(l, orig ? ({ ...orig, id: "x" } as never) : undefined);
        if (parsed) {
          const { id: _id, ...rest } = parsed as typeof parsed & { id?: string };
          void _id;
          return { ...rest, portion_text: rest.portion_text ?? null, grams: rest.grams ?? null };
        }
        // keep partially typed rows so the user can finish them
        return { name: l.name, quantity: Number(l.quantity) > 0 ? Number(l.quantity) : 1, unit: l.unit || "serving", portion_text: null, grams: null, kcal: Number(l.kcal) || 0, protein_g: Number(l.protein_g) || 0, carbs_g: l.carbs_g ? Number(l.carbs_g) : null, fat_g: l.fat_g ? Number(l.fat_g) : null, nutrition_source: "user", confidence: "medium", grocery_category: "other" };
      }),
    });
  };
  return (
    <div className="rounded-2xl border border-border">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wide text-muted">{SLOT_LABEL[meal.slot]}{meal.scheduled_time && ` · ${meal.scheduled_time}`}</p>
          <p className="font-medium">{meal.name}</p>
          <p className="text-xs text-muted">{kcal(total.kcal)} kcal · {Math.round(total.p * 10) / 10} g protein {meal.stated_kcal != null && `· document says ${meal.stated_kcal} kcal`}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setEditing((e) => !e)}>{editing ? "Done" : "Edit"}</Button>
        <Button size="icon-sm" variant="ghost" aria-label="Remove meal" onClick={() => onChange(null)}><Trash2 /></Button>
      </div>
      {!editing ? (
        <ul className="space-y-1 border-t border-border px-3 py-2 text-sm">
          {meal.ingredients.map((i, k) => (
            <li key={k} className="flex items-baseline gap-2">
              <span className="flex-1">{i.name || <em className="text-terracotta">Unnamed ingredient</em>}</span>
              <span className="text-muted">{i.portion_text || `${i.quantity} ${i.unit}`}</span>
              <span className="w-14 text-right tabular-nums">{kcal(i.kcal)}</span>
              <span className="w-14 text-right tabular-nums text-muted">{i.protein_g} g</span>
              <Badge variant={i.nutrition_source === "imported" ? "default" : "warn"} className="hidden sm:inline-flex">{i.nutrition_source === "imported" ? "Imported" : SOURCE_LABEL[i.nutrition_source]}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3 border-t border-border p-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Name" className="sm:col-span-2"><Input value={meal.name} onChange={(e) => onChange({ ...meal, name: e.target.value })} /></Field>
            <Field label="Meal">
              <Select value={meal.slot} onChange={(e) => onChange({ ...meal, slot: e.target.value as ExtractedMeal["slot"] })}>
                {["breakfast", "lunch", "snack", "dinner", "extra"].map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}
              </Select>
            </Field>
            <Field label="Day">
              <Select value={meal.day_of_week} onChange={(e) => onChange({ ...meal, day_of_week: Number(e.target.value) })}>
                {DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
              </Select>
            </Field>
            <Field label="Time"><Input type="time" value={meal.scheduled_time ?? ""} onChange={(e) => onChange({ ...meal, scheduled_time: e.target.value || null })} /></Field>
          </div>
          <LineEditor lines={lines} onChange={setLines} />
          <Field label="Preparation"><Textarea value={meal.instructions ?? ""} onChange={(e) => onChange({ ...meal, instructions: e.target.value || null })} /></Field>
        </div>
      )}
    </div>
  );
}
