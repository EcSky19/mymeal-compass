"use client";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Camera, Check, Info, MapPin, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import type { DayDTO, DayMealDTO } from "@/lib/client/types";
import { SLOT_LABEL, SOURCE_LABEL } from "@/lib/client/format";
import type { AdjustmentProposal } from "@/lib/nutrition/adjust";
import type { ParsedFood, ParsedFoodItem } from "@/lib/logging/parse";
import type { ReplacementOption } from "@/lib/suggest/replacements";
import { formatQuantity } from "@/lib/nutrition/units";
import { cn, kcal } from "@/lib/utils";

const CONF: Record<string, { label: string; variant: "default" | "sea" | "warn" }> = {
  high: { label: "High confidence", variant: "default" },
  medium: { label: "Medium confidence", variant: "sea" },
  low: { label: "Low confidence", variant: "warn" },
};

export function ConfidenceBadge({ c }: { c: string }) {
  const x = CONF[c] ?? CONF.medium;
  return <Badge variant={x.variant}>{x.label}</Badge>;
}

// ---------------------------------------------------------------------------
// Natural-language logging: describe → review → save
// ---------------------------------------------------------------------------

export interface LoggedItem {
  name: string; quantity: number; unit: string; grams: number | null; kcal: number; protein_g: number; carbs_g: number | null; fat_g: number | null;
  nutrition_source: ParsedFoodItem["nutrition_source"]; confidence: ParsedFoodItem["confidence"]; grocery_category: ParsedFoodItem["grocery_category"];
}

type Draft = ParsedFoodItem & { kcalText: string; proteinText: string };

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

async function downscale(file: File, max = 1280): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function DescribeFood({ onReady }: { onReady: (v: { description: string; items: LoggedItem[] } | null) => void }) {
  const { me } = useMe();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(ParsedFood & { notice: string | null; allergen_warnings: { label: string; term: string }[] }) | null>(null);
  const [items, setItems] = useState<Draft[]>([]);

  const sync = (next: Draft[], desc = text) => {
    setItems(next);
    const ready = next.length > 0 && next.every((i) => num(i.kcalText) != null && num(i.proteinText) != null);
    onReady(ready ? {
      description: desc.trim() || next.map((i) => i.name).join(", "),
      items: next.map((i) => {
        const k = num(i.kcalText)!;
        const p = num(i.proteinText)!;
        const edited = k !== i.kcal || p !== i.protein_g;
        return {
          name: i.name, quantity: i.quantity, unit: i.unit, grams: i.grams, kcal: k, protein_g: p,
          carbs_g: edited ? null : i.carbs_g, fat_g: edited ? null : i.fat_g,
          nutrition_source: edited ? "user" : i.nutrition_source, confidence: edited ? "medium" : i.confidence, grocery_category: i.grocery_category,
        };
      }),
    } : null);
  };

  async function estimate(image?: File) {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { text: text.trim() || null };
      if (image) body.image_data_url = await downscale(image);
      const r = await api<NonNullable<typeof result>>("/api/log/parse", { body });
      setResult(r);
      sync(r.items.map((i) => ({ ...i, kcalText: i.kcal == null ? "" : String(Math.round(i.kcal)), proteinText: i.protein_g == null ? "" : String(Math.round(i.protein_g * 10) / 10) })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't estimate that");
    } finally {
      setBusy(false);
    }
  }

  const total = items.reduce((a, i) => ({ k: a.k + (num(i.kcalText) ?? 0), p: a.p + (num(i.proteinText) ?? 0) }), { k: 0, p: 0 });

  return (
    <div className="space-y-3">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Two slices of pepperoni pizza and a small Coke" className="min-h-16" aria-label="What did you eat?" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => estimate()} loading={busy} disabled={text.trim().length < 2}><Sparkles /> Estimate</Button>
        {me.features.ai && (
          <label className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium hover:bg-surface-2", busy && "pointer-events-none opacity-50")}>
            <Camera className="size-4" /> Photo
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void estimate(f); e.target.value = ""; }} />
          </label>
        )}
      </div>
      {!me.features.ai && !result && <p className="text-xs text-muted">Estimates use typical USDA values for common foods. Anything not recognised, you can fill in yourself.</p>}
      {result && (
        <div className="space-y-2">
          {result.notice && <p className="text-xs text-muted">{result.notice}</p>}
          {result.allergen_warnings.map((w) => (
            <p key={w.label} className="flex gap-2 rounded-xl bg-terracotta-soft p-2.5 text-xs text-terracotta"><AlertTriangle className="size-4 shrink-0" />This may contain {w.label.toLowerCase()} ({w.term}), which is on your allergy list.</p>
          ))}
          <ul className="space-y-2">
            {items.map((i, idx) => (
              <li key={idx} className="rounded-2xl border border-border p-3">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <p className="text-sm font-medium">{i.name}</p>
                    <p className="text-xs text-muted">{formatQuantity(i.quantity)} {i.unit}{i.grams ? ` · about ${i.grams} g` : ""} · {SOURCE_LABEL[i.nutrition_source] ?? i.nutrition_source}</p>
                  </div>
                  <ConfidenceBadge c={i.confidence} />
                  <Button size="icon-sm" variant="ghost" aria-label={`Remove ${i.name}`} onClick={() => sync(items.filter((_, j) => j !== idx))}><Trash2 /></Button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted">kcal<Input inputMode="decimal" value={i.kcalText} onChange={(e) => sync(items.map((x, j) => (j === idx ? { ...x, kcalText: e.target.value } : x)))} /></label>
                  <label className="text-xs text-muted">Protein (g)<Input inputMode="decimal" value={i.proteinText} onChange={(e) => sync(items.map((x, j) => (j === idx ? { ...x, proteinText: e.target.value } : x)))} /></label>
                </div>
                {i.assumption && <p className="mt-1.5 flex gap-1 text-xs text-muted"><Info className="mt-0.5 size-3 shrink-0" />{i.assumption}</p>}
              </li>
            ))}
          </ul>
          {result.question && <p className="rounded-xl bg-sea-soft p-2.5 text-xs text-sea">{result.question}</p>}
          <p className="text-sm"><span className="font-semibold">{kcal(total.k)} kcal</span> <span className="text-muted">· {Math.round(total.p * 10) / 10} g protein · overall <span className="lowercase">{CONF[result.confidence]?.label}</span></span></p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Replacement suggestions by context
// ---------------------------------------------------------------------------

const CONTEXTS = [
  ["home", "At home"], ["work", "At work"], ["traveling", "Traveling"], ["restaurant", "Restaurant"], ["grocery", "Grocery store"], ["takeout", "Takeout"],
] as const;
type Ctx = (typeof CONTEXTS)[number][0];

interface SuggestResult { suggestion_id: string | null; budget: { kcal: number; protein_g: number }; options: ReplacementOption[]; ai_used: boolean; notice: string | null; filtered_out: number }

export function SuggestionsTab({ meal, date, busy, onPick }: {
  meal: DayMealDTO; date: string; busy: boolean;
  onPick: (r: { source: "suggestion"; name: string; instructions: string | null; lines: ReplacementOption["lines"]; suggestion_id?: string; option_id: string }) => void;
}) {
  const [context, setContext] = useState<Ctx | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SuggestResult | null>(null);

  async function load(c: Ctx) {
    setContext(c);
    setLoading(true);
    try {
      setResult(await api<SuggestResult>(`/api/day/${date}/replacements`, { body: { meal_id: meal.id, context: c, note: note.trim() || null } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load suggestions");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">Where will you eat?</p>
      <div className="flex flex-wrap gap-2">
        {CONTEXTS.map(([id, label]) => (
          <button key={id} onClick={() => load(id)} aria-pressed={context === id} className={cn("rounded-full border px-3 py-1.5 text-sm font-medium", context === id ? "border-olive bg-olive-soft text-olive-strong" : "border-border hover:bg-surface-2")}>{label}</button>
        ))}
      </div>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything else? e.g. “something warm”, “no cooking”" aria-label="Note for suggestions" onKeyDown={(e) => { if (e.key === "Enter" && context) void load(context); }} />
      {loading && <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {!loading && result && (
        <div className="space-y-2">
          <p className="text-xs text-muted">About {kcal(result.budget.kcal)} kcal and {Math.round(result.budget.protein_g)} g protein fits the rest of your day.{result.filtered_out > 0 ? ` ${result.filtered_out} idea${result.filtered_out > 1 ? "s were" : " was"} left out because of your allergies or exclusions.` : ""}</p>
          {result.notice && <p className="text-xs text-muted">{result.notice}</p>}
          {result.options.length === 0 && <p className="text-sm text-muted">No suggestions fit. Try another place, or enter a meal manually.</p>}
          {result.options.map((o) => (
            <Card key={o.id} className="space-y-2 p-3">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <p className="text-sm font-semibold">{o.name}</p>
                  <p className="text-xs text-muted">{o.reason}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold">{kcal(o.totals.kcal)} kcal</p>
                  <p className="text-muted">{o.totals.protein_g} g protein</p>
                </div>
              </div>
              {o.where && <p className="flex gap-1.5 text-xs"><MapPin className="mt-0.5 size-3 shrink-0 text-sea" />{o.where}</p>}
              <p className="text-xs text-muted">{o.lines.map((l) => `${formatQuantity(l.quantity)} ${l.unit} ${l.name}`).join(" · ")}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={o.fit === "great" ? "default" : o.fit === "good" ? "sea" : "outline"}>{o.fit === "great" ? "Great fit" : o.fit === "good" ? "Good fit" : "Close enough"}</Badge>
                <Badge variant="outline">{o.source === "plan" ? "From your plan" : o.source === "favorite" ? "Favorite" : o.source === "ai" ? "AI idea" : "Meal idea"}</Badge>
                <ConfidenceBadge c={o.confidence} />
                <Button size="sm" className="ml-auto" loading={busy} onClick={() => onPick({ source: "suggestion", name: o.name, instructions: [o.where, o.instructions].filter(Boolean).join("\n") || null, lines: o.lines, suggestion_id: result.suggestion_id ?? undefined, option_id: o.id })}>Choose</Button>
              </div>
            </Card>
          ))}
          <p className="text-[11px] text-muted">Nutrition is estimated from typical values{result.ai_used ? " and AI" : ""}; restaurant and store versions vary. Check allergens on labels and with staff.</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Adjust today's plan
// ---------------------------------------------------------------------------

interface AdjustmentDTO { date: string; is_projection: boolean; proactive: boolean; proposal: AdjustmentProposal }

export function useAdjustment(date: string, day: DayDTO | undefined) {
  // Refetch whenever the day's totals change.
  const sig = day ? `${day.summary.consumed.kcal}-${day.summary.planned.kcal}-${day.meals.map((m) => m.status).join("")}` : "";
  return useApi<AdjustmentDTO>(day ? `/api/day/${date}/adjustment?v=${encodeURIComponent(sig)}` : null);
}

export function AdjustBanner({ adj, onOpen }: { adj: AdjustmentDTO | undefined; onOpen: () => void }) {
  if (!adj || !adj.proactive || adj.proposal.status !== "adjust") return null;
  const saved = adj.proposal.meals.reduce((a, m) => a + (m.before.kcal - m.after.kcal), 0);
  return (
    <Card className="flex items-center gap-3 border-olive/30 bg-olive-soft/40 p-4">
      <RefreshCw className="size-5 shrink-0 text-olive" />
      <p className="flex-1 text-sm">Your day changed. Smaller portions in {adj.proposal.meals.length === 1 ? adj.proposal.meals[0].name : `${adj.proposal.meals.length} meals`} (about {kcal(saved)} kcal) would keep you near your target.</p>
      <Button size="sm" onClick={onOpen}>Review</Button>
    </Card>
  );
}

export function AdjustSheet({ date, adj, open, onOpenChange, onApplied, onRefresh }: {
  date: string; adj: AdjustmentDTO | undefined; open: boolean; onOpenChange: (o: boolean) => void; onApplied: (d: DayDTO) => void; onRefresh: () => void;
}) {
  const p = adj?.proposal;
  const [selected, setSelected] = useState<string[] | null>(null);
  const chosen = selected ?? p?.meals.map((m) => m.meal_id) ?? [];
  const [busy, setBusy] = useState(false);
  const after = p ? p.meals.reduce((a, m) => a - (chosen.includes(m.meal_id) ? m.before.kcal - m.after.kcal : 0), p.projected_before.kcal) : 0;

  async function apply(ids: string[]) {
    setBusy(true);
    try {
      const day = await api<DayDTO>(`/api/day/${date}/actions`, { body: { action: "adjust_day", meal_ids: ids } });
      onApplied(day);
      toast("Today's plan adjusted. Your weekly plan is unchanged.");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't adjust the plan");
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Adjust today's plan" description="Only meals you haven't eaten yet can change. Your weekly plan stays the same."
      footer={p?.status === "adjust" ? (
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Keep my plan</Button>
          <Button variant="outline" onClick={() => { setSelected(null); onRefresh(); }}>Recalculate</Button>
          <Button loading={busy} disabled={chosen.length === 0} onClick={() => apply(chosen)}>{chosen.length === p.meals.length ? "Accept all" : `Accept ${chosen.length}`}</Button>
        </>
      ) : <Button onClick={() => onOpenChange(false)}>Done</Button>}>
      {!p ? <Skeleton className="h-40" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-surface-2 p-2"><p className="text-[11px] text-muted">Target</p><p className="font-semibold">{kcal(p.target_kcal)}</p></div>
            <div className="rounded-xl bg-surface-2 p-2"><p className="text-[11px] text-muted">As planned</p><p className="font-semibold">{kcal(p.projected_before.kcal)}</p></div>
            <div className="rounded-xl bg-olive-soft p-2"><p className="text-[11px] text-muted">With changes</p><p className="font-semibold">{kcal(after)}</p></div>
          </div>
          {p.messages.map((m) => <p key={m} className="text-sm">{m}</p>)}
          {p.meals.map((m) => {
            const on = chosen.includes(m.meal_id);
            return (
              <Card key={m.meal_id} className={cn("p-3", !on && "opacity-60")}>
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" className="mt-1 size-4 accent-[var(--olive)]" checked={on} onChange={(e) => setSelected(e.target.checked ? [...chosen, m.meal_id] : chosen.filter((x) => x !== m.meal_id))} />
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{SLOT_LABEL[m.slot]}: {m.name}</p>
                    <p className="text-xs text-muted">{kcal(m.before.kcal)} → <span className="font-semibold text-foreground">{kcal(m.after.kcal)} kcal</span> · protein {m.before.protein_g} → {m.after.protein_g} g</p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {m.changes.map((c) => (
                        <li key={c.line_id} className="flex items-center gap-1.5">
                          <span className="flex-1">{c.name}</span>
                          <span className="text-muted">{formatQuantity(c.from_quantity)} {c.unit}</span>
                          <ArrowRight className="size-3" />
                          <span className="font-medium">{formatQuantity(c.to_quantity)} {c.unit}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </label>
              </Card>
            );
          })}
          {p.status === "adjust" && <p className="flex gap-1.5 text-xs text-muted"><Check className="mt-0.5 size-3 shrink-0" />You can still change any meal yourself with Edit today&apos;s plan on its card.</p>}
        </div>
      )}
    </Sheet>
  );
}
