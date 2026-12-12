"use client";
import Link from "next/link";
import { Heart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { MealIllustration } from "@/components/meals/meal-illustration";
import { api, useApi } from "@/lib/client/api";
import { portion, SLOT_LABEL } from "@/lib/client/format";
import type { DayMealDTO } from "@/lib/client/types";
import { kcal } from "@/lib/utils";

interface Favorite { id: string; name: string; slot: string | null; ingredients: DayMealDTO["lines"]; kcal: number; protein_g: number; instructions: string | null }

export default function FavoritesPage() {
  const { data, error, mutate } = useApi<Favorite[]>("/api/favorites");
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Favorites</p>
        <h1 className="font-display text-3xl font-semibold">Favorite meals</h1>
        <p className="text-sm text-muted">Use these to replace a meal or add one to any day in the weekly planner.</p>
      </div>
      {error && !data ? <ErrorState error={error} onRetry={() => mutate()} /> : !data ? <Skeleton className="h-40" /> : data.length === 0 ? (
        <EmptyState icon={<Heart />} title="No favorites yet" action={<Button asChild><Link href="/today">Go to today</Link></Button>}>Open any meal and tap Save favorite.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((f) => (
            <Card key={f.id} className="flex gap-4 p-4">
              <MealIllustration lines={f.ingredients} size={64} />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-muted">{f.slot ? SLOT_LABEL[f.slot] : "Meal"}</p>
                <p className="font-medium">{f.name}</p>
                <p className="text-xs text-muted">{kcal(f.kcal)} kcal · {f.protein_g} g protein</p>
                <ul className="mt-2 space-y-0.5 text-xs text-muted">{f.ingredients.map((i, k) => <li key={k}>{i.name} · {portion(i.quantity, i.unit, i.portion_text).main}</li>)}</ul>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} onClick={async () => { try { await api(`/api/favorites/${f.id}`, { method: "DELETE" }); mutate(); toast("Removed from favorites."); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
