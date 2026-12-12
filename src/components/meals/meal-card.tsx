"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Check, ChevronDown, Clock, Heart, MapPin, MoreHorizontal, Pencil, RefreshCw, RotateCcw, Scale, SkipForward, Undo2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { DayMealDTO } from "@/lib/client/types";
import { formatTime } from "@/lib/dates";
import { portion, SLOT_LABEL, SOURCE_LABEL, STATUS_LABEL } from "@/lib/client/format";
import { cn, kcal } from "@/lib/utils";
import { MealIllustration } from "./meal-illustration";
import { useMe } from "@/components/app/me-context";
import { checkMeal } from "@/lib/nutrition/allergens";
import { PortionSheet, ReplaceSheet, RescheduleSheet, ServingSheet, type fromEditable, type ReplaceSubmit } from "./meal-sheets";

export type MealAction =
  | { action: "complete"; meal_id: string; consumption?: { ingredient_id: string; quantity: number; unit?: string }[] }
  | { action: "undo" | "skip" | "revert_replace"; meal_id: string }
  | { action: "reschedule"; meal_id: string; time: string | null }
  | { action: "scale"; meal_id: string; factor: number }
  | { action: "edit"; meal_id: string; name?: string; lines?: NonNullable<ReturnType<typeof fromEditable>>[] }
  | ({ action: "replace"; meal_id: string } & ReplaceSubmit);

const STATUS_VARIANT: Record<string, "default" | "sea" | "warn" | "muted" | "outline"> = {
  planned: "outline", completed: "default", partial: "sea", modified: "sea", replaced: "muted", skipped: "warn",
};

export function MealCard({
  meal, date, today, templateId, readOnly, onAction, onMove, onFavorite, busy,
}: {
  meal: DayMealDTO;
  date: string;
  today: string;
  templateId: string | null;
  readOnly?: boolean;
  busy: boolean;
  onAction: (a: MealAction) => Promise<boolean>;
  onMove: (toDate: string, slot: string) => Promise<boolean>;
  onFavorite: () => void;
}) {
  const { me } = useMe();
  const allergenHits = checkMeal(meal, { allergens: me.preferences?.allergens ?? [] }).allergens;
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<null | "portion" | "replace" | "reschedule" | "serving">(null);
  const eaten = Boolean(meal.log);
  const isReplacement = meal.origin === "replacement" || meal.origin === "unplanned";
  const close = () => setSheet(null);
  const run = async (a: MealAction) => {
    if (await onAction(a)) close();
  };

  if (meal.status === "replaced") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-2 text-sm text-muted">
        <RefreshCw className="size-4" />
        <span className="flex-1 truncate">Replaced: <span className="line-through">{meal.name}</span> · {kcal(meal.planned.kcal)} kcal</span>
      </div>
    );
  }

  const shown = meal.log ?? meal.planned;
  return (
    <Card className={cn("overflow-hidden transition-colors animate-fade-up", eaten && "border-olive/40 bg-olive-soft/30", meal.status === "skipped" && "opacity-70")}>
      <div className="flex items-center gap-3 p-4">
        <button
          type="button"
          disabled={readOnly || busy || meal.status === "skipped"}
          onClick={() => onAction(eaten ? { action: "undo", meal_id: meal.id } : { action: "complete", meal_id: meal.id })}
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full border-2 transition-all",
            eaten ? "border-olive bg-olive text-white dark:text-[#131512]" : "border-border hover:border-olive",
            (readOnly || meal.status === "skipped") && "cursor-not-allowed opacity-50",
          )}
          aria-label={eaten ? `Undo ${meal.name}` : `Mark ${meal.name} as eaten`}
          aria-pressed={eaten}
        >
          {eaten && <Check className="size-4 stroke-[3]" />}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <MealIllustration lines={meal.lines} imageUrl={meal.image_url} size={52} className="hidden min-[400px]:block" />
          <div className="min-w-0 flex-1">
            <p className="whitespace-nowrap text-xs font-medium uppercase tracking-wide text-muted">
              {meal.scheduled_time && <>{formatTime(meal.scheduled_time)} · </>}{SLOT_LABEL[meal.slot]}
            </p>
            <p className={cn("line-clamp-2 font-medium leading-snug", meal.status === "skipped" && "line-through")}>{meal.name}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <Badge variant={STATUS_VARIANT[meal.status]}>{STATUS_LABEL[meal.status]}</Badge>
              {isReplacement && <Badge variant="muted">{meal.origin === "unplanned" ? "Unplanned" : "Replacement"}</Badge>}
              {allergenHits.length > 0 && <Badge variant="warn" title={allergenHits.map((h) => `${h.label}: ${h.term}`).join(", ")}>Contains {allergenHits.map((h) => h.label.toLowerCase()).join(", ")}</Badge>}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums">{kcal(shown.kcal)}<span className="text-xs font-normal text-muted"> kcal</span></p>
            <p className="text-xs tabular-nums text-muted">{shown.protein_g} g protein</p>
          </div>
          <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="border-t border-border/70 bg-surface/50 px-4 pb-4 pt-3">
          {meal.log && (meal.status === "partial" || meal.status === "modified") && (
            <p className="mb-3 rounded-xl bg-sea-soft px-3 py-2 text-xs text-sea">
              Planned {kcal(meal.planned.kcal)} kcal · {meal.planned.protein_g} g protein. You logged {kcal(meal.log.kcal)} kcal · {meal.log.protein_g} g.
            </p>
          )}
          <ul className="space-y-1.5">
            {meal.lines.map((l) => {
              const item = meal.log?.items.find((i) => i.ingredient_id === l.id);
              const p = portion(l.quantity, l.unit, l.portion_text);
              const notEaten = item && item.consumed_quantity === 0;
              return (
                <li key={l.id} className="flex items-baseline gap-3 text-sm">
                  <span className={cn("flex-1", notEaten && "text-muted line-through")}>
                    {l.name}
                    {l.nutrition_source !== "imported" && l.nutrition_source !== "calculated" && (
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-terracotta" title={`Confidence: ${l.confidence}`}>{SOURCE_LABEL[l.nutrition_source]}</span>
                    )}
                  </span>
                  <span className="text-right text-muted">
                    {item && item.ratio !== 1 && !notEaten ? <>{item.consumed_quantity} {l.unit} <span className="text-xs">of {p.main}</span></> : p.main}
                    {p.alt && <span className="ml-1 text-xs text-muted/70">{p.alt}</span>}
                  </span>
                  <span className="w-16 text-right tabular-nums">{kcal(item ? item.kcal : l.kcal)}</span>
                </li>
              );
            })}
          </ul>
          {meal.instructions && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2 p-3 text-sm text-muted">{meal.instructions}</p>}
          {meal.planned.carbs_g === null && <p className="mt-2 text-xs text-muted">Carbs and fat weren&apos;t provided for this meal.</p>}

          {!readOnly && (
            <div className="mt-4 flex flex-wrap gap-2">
              {!eaten && meal.status !== "skipped" && (
                <Button size="sm" onClick={() => onAction({ action: "complete", meal_id: meal.id })} loading={busy}><Check /> Mark as eaten</Button>
              )}
              {eaten && <Button size="sm" variant="secondary" onClick={() => onAction({ action: "undo", meal_id: meal.id })} loading={busy}><Undo2 /> Undo</Button>}
              {meal.status === "skipped" && <Button size="sm" variant="secondary" onClick={() => onAction({ action: "undo", meal_id: meal.id })} loading={busy}><RotateCcw /> Unskip</Button>}
              {meal.status !== "skipped" && <Button size="sm" variant="outline" onClick={() => setSheet("portion")}><Scale /> {eaten ? "Edit portion" : "Modify portion"}</Button>}
              {!eaten && meal.status === "planned" && !isReplacement && <Button size="sm" variant="outline" onClick={() => setSheet("replace")}><RefreshCw /> Replace meal</Button>}
              {isReplacement && <Button size="sm" variant="outline" onClick={() => onAction({ action: "revert_replace", meal_id: meal.id })} loading={busy}><RotateCcw /> Undo replacement</Button>}
              {!eaten && meal.status === "planned" && (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/explore?meal=${meal.id}&date=${date}`}><MapPin /> Find nearby alternative</Link>
                </Button>
              )}
              {!eaten && meal.status === "planned" && <Button size="sm" variant="outline" onClick={() => onAction({ action: "skip", meal_id: meal.id })} loading={busy}><SkipForward /> Skip meal</Button>}
              <Button size="sm" variant="outline" onClick={() => setSheet("reschedule")}><Clock /> Reschedule</Button>
              {!eaten && meal.status === "planned" && <Button size="sm" variant="ghost" onClick={() => setSheet("serving")}><Pencil /> Edit today&apos;s plan</Button>}
              <Button size="sm" variant="ghost" onClick={onFavorite} aria-label="Save as favorite"><Heart /> Save favorite</Button>
            </div>
          )}
          {readOnly && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><MoreHorizontal className="size-3" /> This day is a preview of your plan. Changes start once it&apos;s today, or move meals from the weekly planner.</p>}
        </div>
      )}

      {sheet === "portion" && (
        <PortionSheet meal={meal} open onOpenChange={(o) => !o && close()} busy={busy} onSubmit={(consumption) => run({ action: "complete", meal_id: meal.id, consumption })} />
      )}
      {sheet === "replace" && (
        <ReplaceSheet meal={meal} date={date} templateId={templateId} open onOpenChange={(o) => !o && close()} busy={busy} onSubmit={(r) => run({ action: "replace", meal_id: meal.id, ...r })} />
      )}
      {sheet === "reschedule" && (
        <RescheduleSheet
          meal={meal} date={date} today={today} open onOpenChange={(o) => !o && close()} busy={busy}
          onTime={(time) => run({ action: "reschedule", meal_id: meal.id, time })}
          onMove={async (toDate, slot) => { if (await onMove(toDate, slot)) close(); }}
        />
      )}
      {sheet === "serving" && (
        <ServingSheet
          meal={meal} open onOpenChange={(o) => !o && close()} busy={busy}
          onScale={(factor) => run({ action: "scale", meal_id: meal.id, factor })}
          onEdit={(lines, name) => run({ action: "edit", meal_id: meal.id, lines, name })}
        />
      )}
    </Card>
  );
}
