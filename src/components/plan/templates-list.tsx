"use client";
import Link from "next/link";
import { useState } from "react";
import { Archive, CheckCircle2, Copy, FileUp, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { kcal } from "@/lib/utils";

interface T { id: string; name: string; description: string | null; status: string; is_active: boolean; created_at: string; meal_count: number; day_count: number; avg_kcal: number; avg_protein_g: number }

export function TemplatesList() {
  const { refresh } = useMe();
  const { data, error, mutate } = useApi<T[]>("/api/templates");
  const [busy, setBusy] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(id);
    try {
      await fn();
      await Promise.all([mutate(), refresh()]);
      toast(msg);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Meal plans</p>
          <h1 className="font-display text-3xl font-semibold">My meal plans</h1>
          <p className="text-sm text-muted">Save several weekly plans and switch between them. Your history is never changed.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild><Link href="/plan/library"><Sparkles /> Create a plan for me</Link></Button>
          <Button variant="outline" loading={busy === "sample"} onClick={() => run("sample", () => api("/api/templates/sample", { body: {} }), "Sample plan added.")}><Sparkles /> Add sample plan</Button>
          <Button asChild><Link href="/import"><FileUp /> Import a plan</Link></Button>
        </div>
      </div>
      {error && !data ? <ErrorState error={error} onRetry={() => mutate()} /> : !data ? <Skeleton className="h-40" /> : data.length === 0 ? (
        <EmptyState icon={<FileUp />} title="No meal plans yet" action={<div className="flex flex-wrap justify-center gap-2"><Button asChild><Link href="/plan/library">Create a plan for me</Link></Button><Button variant="outline" asChild><Link href="/import">Import your plan</Link></Button></div>}>Create a plan from your targets and preferences, import your own, or add the sample Mediterranean plan.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((t) => (
            <Card key={t.id} className="flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <Link href={`/plan/templates/${t.id}`} className="hover:underline"><h2 className="font-display text-lg font-semibold">{t.name}</h2></Link>
                {t.is_active ? <Badge><CheckCircle2 className="size-3" /> Active</Badge> : <Badge variant="muted">Saved</Badge>}
              </div>
              {t.description && <p className="text-sm text-muted">{t.description}</p>}
              <p className="text-sm">{t.day_count} days · {t.meal_count} meals · about {kcal(t.avg_kcal)} kcal and {Math.round(t.avg_protein_g)} g protein a day</p>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" asChild><Link href={`/plan/templates/${t.id}`}>View &amp; edit</Link></Button>
                {!t.is_active && <Button size="sm" loading={busy === t.id + "a"} onClick={() => run(t.id + "a", () => api(`/api/templates/${t.id}/activate`, { body: {} }), `${t.name} is now active.`)}>Make active</Button>}
                <Button size="sm" variant="ghost" loading={busy === t.id + "d"} onClick={() => run(t.id + "d", () => api(`/api/templates/${t.id}/duplicate`, { body: {} }), "Plan duplicated.")}><Copy /> Duplicate</Button>
                {!t.is_active && <Button size="sm" variant="ghost" loading={busy === t.id + "x"} onClick={() => run(t.id + "x", () => api(`/api/templates/${t.id}`, { method: "DELETE" }), "Plan archived.")}><Archive /> Archive</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
