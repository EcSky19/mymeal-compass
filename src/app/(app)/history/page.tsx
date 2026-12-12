"use client";
import Link from "next/link";
import { useState } from "react";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useMe } from "@/components/app/me-context";
import { useApi } from "@/lib/client/api";
import { SLOT_LABEL, STATUS_LABEL } from "@/lib/client/format";
import { addDays, formatShortDate } from "@/lib/dates";
import { kcal } from "@/lib/utils";

interface H {
  logs: { id: string; log_date: string; description: string; kcal: number; protein_g: number; is_unplanned: boolean; slot: string | null; status: string | null; revision: number; confidence: string }[];
  days: { plan_date: string; target_calories_kcal: number; target_protein_min_g: number; kcal: number; protein_g: number }[];
}

export default function HistoryPage() {
  const { me } = useMe();
  const [to, setTo] = useState(me.today);
  const [from, setFrom] = useState(addDays(me.today, -13));
  const { data, error, mutate } = useApi<H>(`/api/history?from=${from}&to=${to}`);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Food history</p>
        <h1 className="font-display text-3xl font-semibold">What you actually ate</h1>
        <p className="text-sm text-muted">A permanent record. Changing your plan never rewrites it.</p>
      </div>
      <div className="flex gap-3">
        <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {error && !data ? <ErrorState error={error} onRetry={() => mutate()} /> : !data ? <Skeleton className="h-60" /> : data.days.length === 0 ? (
        <EmptyState icon={<History />} title="Nothing logged in this range">Meals you mark as eaten show up here.</EmptyState>
      ) : (
        <div className="space-y-3">
          {data.days.map((d) => {
            const logs = data.logs.filter((l) => l.log_date === d.plan_date);
            return (
              <Card key={d.plan_date} className="p-4">
                <div className="flex items-baseline justify-between">
                  <Link href={`/today?date=${d.plan_date}`} className="font-semibold hover:underline">{formatShortDate(d.plan_date)}</Link>
                  <span className="text-sm tabular-nums">{kcal(d.kcal)} / {kcal(d.target_calories_kcal)} kcal · {Math.round(d.protein_g)} g protein</span>
                </div>
                {logs.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing logged.</p> : (
                  <ul className="mt-2 divide-y divide-border text-sm">
                    {logs.map((l) => (
                      <li key={l.id} className="flex items-center gap-2 py-1.5">
                        <span className="w-20 text-xs uppercase tracking-wide text-muted">{l.slot ? SLOT_LABEL[l.slot] : "Extra"}</span>
                        <span className="flex-1">{l.description}</span>
                        {l.is_unplanned && <Badge variant="warn">Unplanned</Badge>}
                        {l.status && l.status !== "completed" && <Badge variant="sea">{STATUS_LABEL[l.status]}</Badge>}
                        <span className="w-20 text-right tabular-nums">{kcal(l.kcal)} kcal</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
