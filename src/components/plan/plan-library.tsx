"use client";
import Link from "next/link";
import { useState } from "react";
import { Fish, Leaf, Salad, Sparkles, Timer, Utensils, Wheat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { Review, type ImportResult } from "@/components/import/import-flow";
import { ALLERGENS, isAllergenId } from "@/lib/nutrition/allergens";
import { api, useApi } from "@/lib/client/api";
import { cn, kcal } from "@/lib/utils";

interface Style { id: string; name: string; description: string; diet: string; quick_only: boolean }

const ICON: Record<string, React.ReactNode> = {
  mediterranean: <Salad />, "high-protein": <Utensils />, pescatarian: <Fish />, vegetarian: <Leaf />, vegan: <Wheat />, quick: <Timer />,
};

export function PlanLibrary() {
  const { me } = useMe();
  const { data, error, mutate } = useApi<{ styles: Style[]; ai: boolean }>("/api/plans/library");
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"standard" | "ai">("standard");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [seed, setSeed] = useState(0);

  async function create(style: string, s = seed) {
    setBusy(style);
    try {
      setResult(await api<ImportResult>("/api/plans/generate", { body: { style, mode, seed: s } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create a plan");
    } finally {
      setBusy(null);
    }
  }

  if (result) return <Review initial={result} onCancel={() => setResult(null)} />;
  const allergens = (me.preferences?.allergens ?? []).filter(isAllergenId).map((a) => ALLERGENS[a].label.toLowerCase());
  const exclusions = me.preferences?.excluded_ingredients ?? [];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Plan library</p>
        <h1 className="font-display text-3xl font-semibold">Create a plan for me</h1>
        <p className="text-sm text-muted">
          Pick a style and we&apos;ll build a 7-day plan for {kcal(me.targets.calories_kcal)} kcal and {me.targets.protein_min_g}–{me.targets.protein_max_g} g protein a day.
          {allergens.length > 0 && <> Your allergies ({allergens.join(", ")}) are always left out.</>}
          {exclusions.length > 0 && <> So are foods you never want suggested ({exclusions.slice(0, 4).join(", ")}{exclusions.length > 4 ? "…" : ""}).</>}
          {" "}You review and edit everything before it&apos;s used.
        </p>
      </div>
      {data?.ai && (
        <div className="flex gap-1 rounded-full bg-surface-2 p-1 text-sm sm:w-fit">
          {(["standard", "ai"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={cn("flex-1 rounded-full px-4 py-1.5 font-medium", mode === m ? "bg-surface shadow-sm" : "text-muted")}>
              {m === "standard" ? "Standard (instant)" : "Written by AI (more variety)"}
            </button>
          ))}
        </div>
      )}
      {error && !data ? <ErrorState error={error} onRetry={() => mutate()} /> : !data ? <Skeleton className="h-48" /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.styles.map((s) => (
            <Card key={s.id} className="flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-olive-soft p-2 text-olive [&_svg]:size-5">{ICON[s.id] ?? <Sparkles />}</div>
                <h2 className="font-display text-lg font-semibold">{s.name}</h2>
                {s.quick_only && <Badge variant="sea">≈15 min</Badge>}
              </div>
              <p className="text-sm text-muted">{s.description}</p>
              <div className="mt-auto flex gap-2">
                <Button loading={busy === s.id} disabled={busy !== null} onClick={() => create(s.id)}><Sparkles /> Create this plan</Button>
                {mode === "standard" && <Button variant="ghost" disabled={busy !== null} onClick={() => { const n = seed + 1; setSeed(n); void create(s.id, n); }}>Shuffle</Button>}
              </div>
            </Card>
          ))}
          <Card className="flex flex-col gap-2 p-5">
            <h2 className="font-display text-lg font-semibold">Mediterranean sample plan</h2>
            <p className="text-sm text-muted">A fixed 7-day plan of 28 Greek and Turkish-inspired meals at about 1,750 kcal and 128 g protein. Not resized to your targets.</p>
            <div className="mt-auto"><Button variant="outline" asChild><Link href="/plan/templates">Add it from My meal plans</Link></Button></div>
          </Card>
        </div>
      )}
      <p className="text-xs text-muted">Standard plans use USDA reference values for each ingredient. Brands and recipes vary, so values are estimates.</p>
    </div>
  );
}
