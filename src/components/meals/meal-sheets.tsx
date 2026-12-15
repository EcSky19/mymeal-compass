"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Heart, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { api, useApi } from "@/lib/client/api";
import { toast } from "@/components/ui/toast";
import type { DayMealDTO } from "@/lib/client/types";
import { portion, SLOT_LABEL, SOURCE_LABEL } from "@/lib/client/format";
import { defaultPortion, nutritionForPortion, type FoodResult } from "@/lib/foods/result";
import type { ParsedFood } from "@/lib/logging/parse";
import { plannedTotals, scaleLine } from "@/lib/nutrition/calc";
import { compatibleUnits, formatQuantity } from "@/lib/nutrition/units";
import { categorizeIngredient } from "@/lib/nutrition/categorize";
import { kcal } from "@/lib/utils";
import { checkMeal } from "@/lib/nutrition/allergens";
import { useMe } from "@/components/app/me-context";
import { DescribeFood, SuggestionsTab, type LoggedItem } from "./ai-sheets";
import { BarcodeFood } from "./barcode-food";
import { FoodAutocomplete } from "./food-autocomplete";

type Line = DayMealDTO["lines"][number];

// ---------------------------------------------------------------------------
// Modify portion / ingredient-level consumption
// ---------------------------------------------------------------------------

export function PortionSheet({
  meal, open, onOpenChange, onSubmit, busy,
}: {
  meal: DayMealDTO;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSubmit: (consumption: { ingredient_id: string; quantity: number; unit?: string }[]) => void;
  busy: boolean;
}) {
  const initial = useMemo(() => {
    const map: Record<string, { eaten: boolean; qty: string; unit: string }> = {};
    for (const l of meal.lines) {
      const item = meal.log?.items.find((i) => i.ingredient_id === l.id);
      const q = item ? item.consumed_quantity : l.quantity;
      map[l.id] = { eaten: item ? item.consumed_quantity > 0 : true, qty: String(item && item.consumed_quantity === 0 ? l.quantity : q), unit: l.unit };
    }
    return map;
  }, [meal]);
  const [state, setState] = useState(initial);
  const [lastMeal, setLastMeal] = useState(meal);
  if (lastMeal !== meal) {
    setLastMeal(meal);
    setState(initial);
  }

  const rows = meal.lines.map((l) => {
    const s = state[l.id];
    const q = Number(s.qty);
    let n = { kcal: 0, protein_g: 0 };
    let invalid = false;
    if (s.eaten) {
      if (!(q >= 0) || s.qty.trim() === "") invalid = true;
      else {
        try {
          n = scaleLine(l, q, s.unit);
        } catch {
          invalid = true;
        }
      }
    }
    return { l, s, n, invalid };
  });
  const total = rows.reduce((a, r) => ({ kcal: a.kcal + r.n.kcal, protein_g: a.protein_g + r.n.protein_g }), { kcal: 0, protein_g: 0 });
  const anyInvalid = rows.some((r) => r.invalid);
  const nothing = rows.every((r) => !r.s.eaten || Number(r.s.qty) === 0);

  const set = (id: string, patch: Partial<{ eaten: boolean; qty: string; unit: string }>) => setState((p) => ({ ...p, [id]: { ...p[id], ...patch } }));

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="How much did you eat?"
      description={`${meal.name}. Untick anything you didn't eat, or change the amount.`}
      footer={
        <>
          <div className="mr-auto text-sm">
            <span className="font-semibold">{kcal(total.kcal)} kcal</span>
            <span className="text-muted"> · {Math.round(total.protein_g * 10) / 10} g protein</span>
            <span className="block text-xs text-muted">Planned {kcal(meal.planned.kcal)} kcal · {meal.planned.protein_g} g</span>
          </div>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            loading={busy}
            disabled={anyInvalid || nothing}
            onClick={() => onSubmit(rows.map((r) => ({ ingredient_id: r.l.id, quantity: r.s.eaten ? Number(r.s.qty) : 0, unit: r.s.unit })))}
          >
            {meal.log ? "Update" : "Log meal"}
          </Button>
        </>
      }
    >
      <ul className="divide-y divide-border">
        {rows.map(({ l, s, n, invalid }) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
            <input
              type="checkbox"
              className="size-5 accent-[var(--olive)]"
              checked={s.eaten}
              onChange={(e) => set(l.id, { eaten: e.target.checked })}
              aria-label={`Ate ${l.name}`}
            />
            <div className="min-w-0 flex-1">
              <p className={s.eaten ? "text-sm font-medium" : "text-sm text-muted line-through"}>{l.name}</p>
              <p className="text-xs text-muted">Planned {portion(l.quantity, l.unit, l.portion_text).main} · {kcal(l.kcal)} kcal</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                inputMode="decimal"
                className="h-9 w-20 text-right"
                value={s.qty}
                disabled={!s.eaten}
                aria-invalid={invalid}
                onChange={(e) => set(l.id, { qty: e.target.value.replace(",", ".") })}
                aria-label={`Amount of ${l.name}`}
              />
              <Select className="h-9 w-24" value={s.unit} disabled={!s.eaten} onChange={(e) => set(l.id, { unit: e.target.value })} aria-label="Unit">
                {compatibleUnits(l.unit).map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <span className="w-16 text-right text-xs tabular-nums text-muted">{s.eaten && !invalid ? `${kcal(n.kcal)} kcal` : "—"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        {[0.5, 0.75, 1, 1.25].map((f) => (
          <Button key={f} variant="secondary" size="sm" onClick={() => setState(Object.fromEntries(meal.lines.map((l) => [l.id, { eaten: true, unit: l.unit, qty: String(Math.round(l.quantity * f * 100) / 100) }])))}>
            {f === 1 ? "Full portion" : `${f * 100}%`}
          </Button>
        ))}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Ingredient line editor (manual replacement, plan edits)
// ---------------------------------------------------------------------------

export interface EditableLine {
  id?: string;
  name: string;
  quantity: string;
  unit: string;
  kcal: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
  nutrition_source: string;
  confidence: string;
  grocery_category: string;
  portion_text?: string | null;
  grams?: number | null;
  /** Per-100 g values of a food picked from search: quantity and unit changes recalculate from it. */
  basis?: Pick<FoodResult, "per100g" | "units"> | null;
  /** Nutrition came from a lookup or estimate in this edit, so keep its source, confidence and grams. */
  auto?: boolean;
}

export function toEditable(l: Partial<Line>): EditableLine {
  return {
    id: l.id,
    name: l.name ?? "",
    quantity: l.quantity != null ? String(l.quantity) : "1",
    unit: l.unit ?? "serving",
    kcal: l.kcal != null ? String(l.kcal) : "",
    protein_g: l.protein_g != null ? String(l.protein_g) : "",
    carbs_g: l.carbs_g != null ? String(l.carbs_g) : "",
    fat_g: l.fat_g != null ? String(l.fat_g) : "",
    nutrition_source: l.nutrition_source ?? "user",
    confidence: l.confidence ?? "medium",
    grocery_category: l.grocery_category ?? "other",
    portion_text: l.portion_text ?? null,
    grams: l.grams ?? null,
  };
}

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const str = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n * 10) / 10));

export function fromEditable(e: EditableLine, original?: Line) {
  const quantity = num(e.quantity);
  const k = num(e.kcal);
  const p = num(e.protein_g);
  if (!e.name.trim() || quantity == null || !(quantity > 0) || k == null || k < 0 || p == null || p < 0) return null;
  const c = num(e.carbs_g);
  const f = num(e.fat_g);
  const changed = !original || original.kcal !== k || original.protein_g !== p || original.name !== e.name || original.quantity !== quantity || original.unit !== e.unit;
  const keep = Boolean(e.auto) || !changed;
  return {
    ...(e.id ? { id: e.id } : {}),
    name: e.name.trim(),
    quantity,
    unit: e.unit.trim() || "serving",
    portion_text: changed ? null : e.portion_text ?? null,
    grams: keep ? e.grams ?? null : null,
    kcal: k,
    protein_g: p,
    carbs_g: c,
    fat_g: f,
    nutrition_source: (keep ? e.nutrition_source : "user") as Line["nutrition_source"],
    confidence: (keep ? e.confidence : "medium") as Line["confidence"],
    grocery_category: (e.grocery_category === "other" ? categorizeIngredient(e.name) : e.grocery_category) as NonNullable<Line["grocery_category"]>,
  };
}

/** A line filled from a food picked in the type-ahead, at its default portion. */
export function lineFromFood(l: EditableLine, food: FoodResult): EditableLine {
  const portion = defaultPortion(food);
  const n = nutritionForPortion(food, portion.quantity, portion.unit);
  return {
    ...l,
    name: food.brand ? `${food.name} (${food.brand})` : food.name,
    quantity: String(portion.quantity),
    unit: portion.unit,
    kcal: str(n?.kcal ?? food.per100g.kcal),
    protein_g: str(n?.protein_g ?? food.per100g.protein_g),
    carbs_g: str(n ? n.carbs_g : food.per100g.carbs_g),
    fat_g: str(n ? n.fat_g : food.per100g.fat_g),
    grams: n?.grams ?? 100,
    nutrition_source: food.source,
    confidence: food.confidence,
    grocery_category: food.category,
    portion_text: null,
    basis: { per100g: food.per100g, units: food.units },
    auto: true,
  };
}

/** Recalculate a picked food's values after its quantity or unit changed. */
function rescale(l: EditableLine): EditableLine {
  if (!l.basis) return l;
  const q = num(l.quantity);
  const n = q != null ? nutritionForPortion(l.basis, q, l.unit) : null;
  if (!n) return l; // unit we can't convert: keep the last values
  return { ...l, kcal: str(n.kcal), protein_g: str(n.protein_g), carbs_g: str(n.carbs_g), fat_g: str(n.fat_g), grams: n.grams };
}

const needsNutrition = (l: EditableLine) => l.name.trim().length >= 2 && (num(l.kcal) == null || num(l.protein_g) == null);

/**
 * Estimate calories and macros for a free-text ingredient (AI when configured, typical
 * USDA values otherwise). Returns null when nothing could be estimated.
 */
export async function estimateLine(l: EditableLine): Promise<EditableLine | null> {
  const q = num(l.quantity);
  const amount = q != null && q > 0 ? `${formatQuantity(q)} ${l.unit.trim() || "serving"} ` : "";
  // Commas would split one ingredient ("Greek yogurt, plain") into several.
  const text = `${amount}${l.name.trim().replace(/[,;]+/g, " ")}`;
  try {
    const r = await api<ParsedFood>("/api/log/parse", { body: { text } });
    if (!r.items.length || !r.items.every((i) => i.kcal != null && i.protein_g != null)) return null;
    const grams = r.items.every((i) => i.grams != null) ? r.items.reduce((a, i) => a + i.grams!, 0) : null;
    return {
      ...l,
      kcal: str(r.totals.kcal),
      protein_g: str(r.totals.protein_g),
      carbs_g: str(r.totals.carbs_g),
      fat_g: str(r.totals.fat_g),
      grams: grams != null ? Math.round(grams) : null,
      nutrition_source: r.method === "ai" ? "ai_estimate" : r.items[0].nutrition_source,
      confidence: r.confidence,
      grocery_category: l.grocery_category === "other" ? r.items[0].grocery_category : l.grocery_category,
      portion_text: null,
      basis: null,
      auto: true,
    };
  } catch {
    return null;
  }
}

/** Fill in any ingredient that has a name but no calories or protein yet. */
export async function fillMissingNutrition(lines: EditableLine[]): Promise<EditableLine[]> {
  return Promise.all(lines.map(async (l) => (needsNutrition(l) ? (await estimateLine(l)) ?? l : l)));
}

/** Every line has a name and an amount (nutrition can still be estimated on save). */
export const linesReady = (lines: EditableLine[]) => lines.length > 0 && lines.every((l) => l.name.trim() && (num(l.quantity) ?? 0) > 0);

/** "Add calories and protein for X" when some lines still have no values, else null. */
export function missingNutritionMessage(lines: EditableLine[]): string | null {
  const missing = lines.filter((l) => num(l.kcal) == null || num(l.protein_g) == null).map((l) => l.name.trim() || "the unnamed ingredient");
  return missing.length ? `We couldn't estimate ${missing.join(", ")}. Add calories and protein, or pick a suggestion as you type.` : null;
}

/**
 * Save helper for sheets that use LineEditor: estimates anything missing, updates the
 * lines, then returns the parsed lines, or null (after a toast) if values are still missing.
 */
export async function completeLines(lines: EditableLine[], setLines: (l: EditableLine[]) => void, originals: Line[] = []) {
  const filled = await fillMissingNutrition(lines);
  setLines(filled);
  const msg = missingNutritionMessage(filled);
  if (msg) {
    toast.error(msg);
    return null;
  }
  const parsed = filled.map((l, i) => fromEditable(l, originals.find((x) => x.id === l.id) ?? originals[i]));
  return parsed.every(Boolean) ? (parsed as NonNullable<ReturnType<typeof fromEditable>>[]) : null;
}

export function LineEditor({ lines, onChange }: { lines: EditableLine[]; onChange: (l: EditableLine[]) => void }) {
  // Estimates finish after the user may have edited other lines: always apply them to the latest lines.
  const latest = useRef(lines);
  useLayoutEffect(() => { latest.current = lines; }, [lines]);
  const [estimating, setEstimating] = useState<Set<number>>(new Set());
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const set = (i: number, patch: Partial<EditableLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setAmount = (i: number, patch: Partial<EditableLine>) => onChange(lines.map((l, j) => (j === i ? rescale({ ...l, ...patch }) : l)));
  const setValue = (i: number, patch: Partial<EditableLine>) => set(i, { ...patch, basis: null, auto: false });
  const toggle = (s: Set<number>, i: number, on: boolean) => { const n = new Set(s); if (on) n.add(i); else n.delete(i); return n; };

  async function estimate(i: number) {
    const line = latest.current[i];
    if (!line || estimating.has(i)) return;
    setEstimating((s) => toggle(s, i, true));
    setFailed((s) => toggle(s, i, false));
    const est = await estimateLine(line);
    setEstimating((s) => toggle(s, i, false));
    const now = latest.current[i];
    if (!now || now.name !== line.name) return; // the user changed it meanwhile
    if (!est) return setFailed((s) => toggle(s, i, true));
    onChange(latest.current.map((l, j) => (j === i ? est : l)));
  }

  return (
    <div className="space-y-3">
      {lines.map((l, i) => (
        <div key={i} className="rounded-2xl border border-border p-3">
          <div className="flex gap-2">
            <FoodAutocomplete
              value={l.name}
              onChange={(name) => { setFailed((s) => toggle(s, i, false)); set(i, { name, basis: null, auto: false }); }}
              onPick={(food) => { setFailed((s) => toggle(s, i, false)); onChange(lines.map((x, j) => (j === i ? lineFromFood(x, food) : x))); }}
              onBlur={() => { if (needsNutrition(latest.current[i] ?? l)) void estimate(i); }}
            />
            <Button variant="ghost" size="icon" aria-label="Remove ingredient" onClick={() => { setEstimating(new Set()); setFailed(new Set()); onChange(lines.filter((_, j) => j !== i)); }} disabled={lines.length === 1}>
              <Trash2 />
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            <Input inputMode="decimal" placeholder="Qty" value={l.quantity} onChange={(e) => setAmount(i, { quantity: e.target.value })} aria-label="Quantity" />
            <Input placeholder="Unit" value={l.unit} onChange={(e) => setAmount(i, { unit: e.target.value })} aria-label="Unit" />
            <Input inputMode="decimal" placeholder="kcal" value={l.kcal} onChange={(e) => setValue(i, { kcal: e.target.value })} aria-label="Calories" />
            <Input inputMode="decimal" placeholder="Protein g" value={l.protein_g} onChange={(e) => setValue(i, { protein_g: e.target.value })} aria-label="Protein grams" />
            <Input inputMode="decimal" placeholder="Carbs g" value={l.carbs_g} onChange={(e) => setValue(i, { carbs_g: e.target.value })} aria-label="Carbohydrate grams" />
            <Input inputMode="decimal" placeholder="Fat g" value={l.fat_g} onChange={(e) => setValue(i, { fat_g: e.target.value })} aria-label="Fat grams" />
          </div>
          {estimating.has(i) ? (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-muted" aria-live="polite"><Loader2 className="size-3 animate-spin" /> Estimating nutrition…</p>
          ) : needsNutrition(l) ? (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              {failed.has(i) ? "We couldn't estimate this one. Enter calories and protein, or try a more common name." : "Pick a suggestion, or we'll estimate the nutrition for you."}
              <button type="button" className="inline-flex items-center gap-1 font-medium text-sea hover:underline" onClick={() => void estimate(i)}><Sparkles className="size-3" /> Estimate now</button>
            </p>
          ) : l.auto ? (
            <p className="mt-1.5 text-xs text-muted">{SOURCE_LABEL[l.nutrition_source] ?? l.nutrition_source}{l.grams ? ` · about ${l.grams} g` : ""}{l.basis ? " · updates with the amount" : ""}</p>
          ) : null}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...lines, toEditable({})])}>
        <Plus /> Add ingredient
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Replace meal
// ---------------------------------------------------------------------------

interface TemplateMeal { id: string; day_of_week: number; slot: string; name: string; lines: Line[]; planned: { kcal: number; protein_g: number }; instructions: string | null }
interface Favorite { id: string; name: string; slot: string | null; ingredients: Line[]; kcal: number; protein_g: number; instructions: string | null }

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type ReplaceSubmit =
  | { source: "plan" | "favorite" | "manual"; name: string; instructions: string | null; lines: ReturnType<typeof fromEditable>[] }
  | { source: "suggestion"; name: string; instructions: string | null; lines: NonNullable<ReturnType<typeof fromEditable>>[]; suggestion_id?: string; option_id: string };

export function ReplaceSheet({
  meal, date, templateId, open, onOpenChange, onSubmit, busy,
}: {
  meal: DayMealDTO;
  date: string;
  templateId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSubmit: (r: ReplaceSubmit) => void;
  busy: boolean;
}) {
  const { me } = useMe();
  const [tab, setTab] = useState<"suggest" | "plan" | "favorite" | "manual">("suggest");
  const { data: template } = useApi<{ meals: TemplateMeal[] }>(open && templateId ? `/api/templates/${templateId}` : null);
  const { data: favorites } = useApi<Favorite[]>(open ? "/api/favorites" : null);
  const [name, setName] = useState("");
  const [lines, setLines] = useState<EditableLine[]>([toEditable({})]);

  const options = (template?.meals ?? [])
    .filter((m) => m.name !== meal.name)
    .sort((a, b) => Number(b.slot === meal.slot) - Number(a.slot === meal.slot) || Math.abs(a.planned.kcal - meal.planned.kcal) - Math.abs(b.planned.kcal - meal.planned.kcal));
  const unique = options.filter((m, i) => options.findIndex((x) => x.name === m.name) === i);

  const pick = (src: "plan" | "favorite", name: string, ls: Line[], instructions: string | null) =>
    onSubmit({ source: src, name, instructions, lines: ls.map((l) => fromEditable(toEditable({ ...l, id: undefined }))) });

  const manualLines = lines.map((l) => fromEditable(l));
  const manualValid = Boolean(name.trim()) && linesReady(lines);
  const manualTotals = manualLines.every(Boolean) ? plannedTotals(manualLines.map((l, i) => ({ ...l!, id: String(i) }))) : null;
  const [estimatingSave, setEstimatingSave] = useState(false);
  async function submitManual() {
    setEstimatingSave(true);
    try {
      const done = await completeLines(lines, setLines);
      if (done) onSubmit({ source: "manual", name: name.trim(), instructions: null, lines: done });
    } finally {
      setEstimatingSave(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Replace ${SLOT_LABEL[meal.slot].toLowerCase()}`}
      description={`Instead of ${meal.name} (${kcal(meal.planned.kcal)} kcal, ${meal.planned.protein_g} g protein). Your weekly plan stays the same.`}
      footer={
        tab === "manual" ? (
          <>
            {manualTotals && <span className="mr-auto text-sm">{kcal(manualTotals.kcal)} kcal · {manualTotals.protein_g} g protein</span>}
            <Button loading={busy || estimatingSave} disabled={!manualValid} onClick={() => void submitManual()}>
              Use this meal
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="mb-4 flex gap-1 rounded-full bg-surface-2 p-1 text-sm">
        {(["suggest", "plan", "favorite", "manual"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-full px-2 py-1.5 font-medium ${tab === t ? "bg-surface shadow-sm" : "text-muted"}`}>
            {t === "suggest" ? "Suggestions" : t === "plan" ? "My plan" : t === "favorite" ? "Favorites" : "Manual"}
          </button>
        ))}
      </div>
      {tab === "suggest" && (
        <SuggestionsTab meal={meal} date={date} busy={busy} onPick={(r) => onSubmit({ ...r, lines: r.lines.map((l) => ({ ...l, portion_text: l.portion_text ?? null, grams: l.grams ?? null, grocery_category: l.grocery_category ?? "other" })) })} />
      )}
      {tab === "plan" && (
        <ul className="space-y-2">
          {!templateId && <p className="text-sm text-muted">No active meal plan. Import or choose one first.</p>}
          {unique.slice(0, 20).map((m) => {
            const hit = checkMeal({ name: m.name, lines: m.lines }, { allergens: me.preferences?.allergens ?? [] }).allergens[0];
            return (
            <li key={m.id}>
              <button disabled={busy} onClick={() => pick("plan", m.name, m.lines, m.instructions)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border p-3 text-left hover:bg-surface-2">
                <div>
                  <p className="text-sm font-medium">{m.name}</p>
                  <p className="text-xs text-muted">{SLOT_LABEL[m.slot]} · {DAYS[m.day_of_week - 1]}{hit ? <span className="text-terracotta"> · contains {hit.label.toLowerCase()}</span> : null}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold">{kcal(m.planned.kcal)} kcal</p>
                  <p className="text-muted">{m.planned.protein_g} g protein</p>
                </div>
              </button>
            </li>
            );
          })}
        </ul>
      )}
      {tab === "favorite" && (
        <ul className="space-y-2">
          {favorites?.length === 0 && <p className="text-sm text-muted">No favorites yet. Tap the heart on any meal to save it.</p>}
          {favorites?.map((f) => (
            <li key={f.id}>
              <button disabled={busy} onClick={() => pick("favorite", f.name, f.ingredients, f.instructions)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border p-3 text-left hover:bg-surface-2">
                <div className="flex items-center gap-2">
                  <Heart className="size-4 text-terracotta" />
                  <span className="text-sm font-medium">{f.name}</span>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold">{kcal(f.kcal)} kcal</p>
                  <p className="text-muted">{f.protein_g} g protein</p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === "manual" && (
        <div className="space-y-4">
          <Field label="Meal name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grilled sea bass with rice" />
          </Field>
          <LineEditor lines={lines} onChange={setLines} />
          <p className="text-xs text-muted">Start typing to pick a food and its nutrition fills in. Values you type yourself are labelled &ldquo;Entered by you&rdquo;.</p>
        </div>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Reschedule (time today, or move to another day)
// ---------------------------------------------------------------------------

export function RescheduleSheet({
  meal, date, today, open, onOpenChange, onTime, onMove, busy,
}: {
  meal: DayMealDTO; date: string; today: string; open: boolean; onOpenChange: (o: boolean) => void;
  onTime: (t: string | null) => void; onMove: (toDate: string, slot: string) => void; busy: boolean;
}) {
  const [time, setTime] = useState(meal.scheduled_time ?? "");
  const [toDate, setToDate] = useState(date);
  const [slot, setSlot] = useState<string>(meal.slot);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Reschedule meal" description={meal.name}>
      <div className="space-y-6">
        <div className="space-y-3">
          <Field label="New time today">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Button variant="secondary" loading={busy} onClick={() => onTime(time || null)}>Save time</Button>
        </div>
        {meal.status === "planned" && (
          <div className="space-y-3 border-t border-border pt-5">
            <p className="text-sm font-medium">Or move it to another day</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Day">
                <Input type="date" min={today} value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </Field>
              <Field label="Meal">
                <Select value={slot} onChange={(e) => setSlot(e.target.value)}>
                  {["breakfast", "lunch", "snack", "dinner", "extra"].map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}
                </Select>
              </Field>
            </div>
            <Button loading={busy} disabled={!toDate || toDate < today || (toDate === date && slot === meal.slot)} onClick={() => onMove(toDate, slot)}>
              Move meal
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Serving size for today's plan
// ---------------------------------------------------------------------------

export function ServingSheet({ meal, open, onOpenChange, onScale, onEdit, busy }: {
  meal: DayMealDTO; open: boolean; onOpenChange: (o: boolean) => void; onScale: (f: number) => void;
  onEdit: (lines: NonNullable<ReturnType<typeof fromEditable>>[], name: string) => void; busy: boolean;
}) {
  const [factor, setFactor] = useState("1");
  const [lines, setLines] = useState<EditableLine[]>(() => meal.lines.map(toEditable));
  const [name, setName] = useState(meal.name);
  const f = Number(factor);
  const [estimatingSave, setEstimatingSave] = useState(false);
  async function saveIngredients() {
    setEstimatingSave(true);
    try {
      const done = await completeLines(lines, setLines, meal.lines);
      if (done) onEdit(done, name);
    } finally {
      setEstimatingSave(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Change today's plan" description="Adjust serving size or swap ingredients for this day only. Your weekly plan is not changed.">
      <div className="space-y-6">
        <div className="space-y-2">
          <p className="text-sm font-medium">Serving size</p>
          <div className="flex flex-wrap items-center gap-2">
            {[0.5, 0.75, 1.25, 1.5].map((x) => (
              <Button key={x} size="sm" variant={f === x ? "default" : "secondary"} onClick={() => setFactor(String(x))}>{x}×</Button>
            ))}
            <Input className="h-8 w-20" inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} aria-label="Serving multiplier" />
          </div>
          <p className="text-xs text-muted">{f > 0 ? `${kcal(meal.planned.kcal * f)} kcal · ${Math.round(meal.planned.protein_g * f * 10) / 10} g protein` : "Enter a number above 0"}</p>
          <Button size="sm" loading={busy} disabled={!(f > 0 && f <= 10) || f === 1} onClick={() => onScale(f)}>Apply serving size</Button>
        </div>
        <div className="space-y-3 border-t border-border pt-5">
          <p className="text-sm font-medium">Ingredients</p>
          <Field label="Meal name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <LineEditor lines={lines} onChange={setLines} />
          <Button size="sm" loading={busy || estimatingSave} disabled={!linesReady(lines) || !name.trim()} onClick={() => void saveIngredients()}>
            Save ingredients
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Log unplanned meal (manual entry; natural-language AI logging is Phase 2)
// ---------------------------------------------------------------------------

export interface UnplannedSubmit {
  description: string; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null; replaces_meal_id: string | null; items?: LoggedItem[];
}

export function UnplannedSheet({ meals, open, onOpenChange, onSubmit, busy }: {
  meals: DayMealDTO[]; open: boolean; onOpenChange: (o: boolean) => void; busy: boolean;
  onSubmit: (v: UnplannedSubmit) => void;
}) {
  const [mode, setMode] = useState<"describe" | "barcode" | "numbers">("describe");
  const [described, setDescribed] = useState<{ description: string; items: LoggedItem[] } | null>(null);
  const [description, setDescription] = useState("");
  const [k, setK] = useState("");
  const [p, setP] = useState("");
  const [c, setC] = useState("");
  const [f, setF] = useState("");
  const [replaces, setReplaces] = useState("");
  const replaceable = meals.filter((m) => m.status === "planned");
  const valid = mode !== "numbers" ? Boolean(described) : description.trim() && num(k) != null && num(k)! >= 0 && num(p) != null && num(p)! >= 0;
  const submit = () => {
    if (mode !== "numbers" && described) {
      const t = described.items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, protein_g: a.protein_g + i.protein_g }), { kcal: 0, protein_g: 0 });
      onSubmit({ description: described.description.slice(0, 500), kcal: t.kcal, protein_g: t.protein_g, carbs_g: null, fat_g: null, replaces_meal_id: replaces || null, items: described.items });
    } else {
      onSubmit({ description: description.trim(), kcal: num(k)!, protein_g: num(p)!, carbs_g: num(c), fat_g: num(f), replaces_meal_id: replaces || null });
    }
  };
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Log unplanned meal"
      description="Something you ate that wasn't on the plan. That's normal. Log it and carry on."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button loading={busy} disabled={!valid} onClick={submit}>Log meal</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1 rounded-full bg-surface-2 p-1 text-sm">
          {(["describe", "barcode", "numbers"] as const).map((t) => (
            <button key={t} onClick={() => { setMode(t); setDescribed(null); }} className={`flex-1 rounded-full px-3 py-1.5 font-medium ${mode === t ? "bg-surface shadow-sm" : "text-muted"}`}>
              {t === "describe" ? "Describe it" : t === "barcode" ? "Barcode" : "Enter numbers"}
            </button>
          ))}
        </div>
        {mode === "describe" ? <DescribeFood onReady={setDescribed} /> : mode === "barcode" ? <BarcodeFood onReady={setDescribed} /> : (
          <>
            <Field label="What did you eat?">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Chicken gyro from the food truck" className="min-h-16" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Calories (kcal)"><Input inputMode="decimal" value={k} onChange={(e) => setK(e.target.value)} /></Field>
              <Field label="Protein (g)"><Input inputMode="decimal" value={p} onChange={(e) => setP(e.target.value)} /></Field>
              <Field label="Carbs (g)" hint="Optional"><Input inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} /></Field>
              <Field label="Fat (g)" hint="Optional"><Input inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} /></Field>
            </div>
          </>
        )}
        <Field label="Did it replace a planned meal?">
          <Select value={replaces} onChange={(e) => setReplaces(e.target.value)}>
            <option value="">No, it was in addition to my plan</option>
            {replaceable.map((m) => <option key={m.id} value={m.id}>Instead of {SLOT_LABEL[m.slot].toLowerCase()}: {m.name}</option>)}
          </Select>
        </Field>
      </div>
    </Sheet>
  );
}

export { formatQuantity };
