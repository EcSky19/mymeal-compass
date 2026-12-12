"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ShoppingBasket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { toast } from "@/components/ui/toast";

interface GroceryState { week_start: string; checks: Record<string, "bought" | "home">; people: number; updated_at: string | null }
import type { DayDTO } from "@/lib/client/types";
import { addDays, formatShortDate, weekStart } from "@/lib/dates";
import { buildGroceryList, GROCERY_LABEL } from "@/lib/nutrition/grocery";
import { cn } from "@/lib/utils";

export function GroceryView() {
  const { me } = useMe();
  const [start, setStart] = useState(weekStart(me.today));
  const [people, setPeople] = useState("1");
  const { data } = useApi<{ days: DayDTO[] }>(`/api/week/${start}`);
  const { data: saved } = useApi<GroceryState>(`/api/grocery/${start}`);
  const [checks, setChecks] = useState<Record<string, "bought" | "home">>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [migrate, setMigrate] = useState<GroceryState["checks"] | null>(null);
  const legacyKey = `mmc-grocery-${me.user.id}-${start}`;

  const persist = useCallback((next: GroceryState["checks"], ppl: number) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api(`/api/grocery/${start}`, { method: "PUT", body: { checks: next, people: ppl } }).catch(() => toast.error("Couldn't sync your list. Check your connection and tick it again."));
    }, 400);
  }, [start]);
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  // Hydrate once per week from the server. Lists saved only on this device by an older version are moved up once.
  if (saved && saved.week_start === start && loadedKey !== start) {
    setLoadedKey(start);
    let initial = saved.checks;
    if (!saved.updated_at && typeof window !== "undefined") {
      try {
        const legacy = JSON.parse(localStorage.getItem(legacyKey) ?? "{}");
        if (legacy && typeof legacy === "object" && Object.keys(legacy).length) { initial = legacy; setMigrate(legacy); }
      } catch { /* ignore */ }
    }
    setChecks(initial);
    setPeople(String(saved.people));
  }
  const migrated = useRef<object | null>(null);
  useEffect(() => {
    if (migrate && saved && migrated.current !== migrate) { migrated.current = migrate; persist(migrate, saved.people); }
  }, [migrate, saved, persist]);
  useEffect(() => { if (saved?.updated_at) localStorage.removeItem(legacyKey); }, [saved?.updated_at, legacyKey]);

  const peopleNum = Math.min(20, Math.max(1, Math.round(Number(people)) || 1));
  const setCheck = (k: string, v: "bought" | "home" | null) => {
    const next = { ...checks };
    if (v) next[k] = v; else delete next[k];
    setChecks(next);
    persist(next, peopleNum);
  };
  const changePeople = (v: string) => {
    setPeople(v);
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 20) persist(checks, n);
  };

  const list = useMemo(() => {
    if (!data) return null;
    const lines = data.days.filter((d) => d.date >= me.today).flatMap((d) => d.meals.filter((m) => m.status === "planned" || m.status === "partial").flatMap((m) => m.lines));
    return buildGroceryList(lines, peopleNum);
  }, [data, peopleNum, me.today]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Grocery list</p>
          <h1 className="font-display text-3xl font-semibold">Shopping for {formatShortDate(start)} – {formatShortDate(addDays(start, 6))}</h1>
          <p className="text-sm text-muted">Built from the meals still ahead of you this week. It updates when you change, move or replace meals, and your ticks sync across your devices.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}><ChevronRight /></Button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">People eating <Input className="h-8 w-16" inputMode="numeric" value={people} onChange={(e) => changePeople(e.target.value)} /></label>
      {!list ? <Skeleton className="h-60" /> : list.length === 0 ? (
        <EmptyState icon={<ShoppingBasket />} title="Nothing to buy">No upcoming planned meals this week.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((g) => (
            <Card key={g.category} className="p-4">
              <h2 className="font-semibold">{GROCERY_LABEL[g.category]}</h2>
              <ul className="mt-2 divide-y divide-border">
                {g.items.map((i) => {
                  const state = checks[i.key];
                  return (
                    <li key={i.key} className="flex items-center gap-3 py-2 text-sm">
                      <input type="checkbox" className="size-4 accent-[var(--olive)]" checked={state === "bought"} onChange={(e) => setCheck(i.key, e.target.checked ? "bought" : null)} aria-label={`Bought ${i.name}`} />
                      <span className={cn("flex-1", state && "text-muted line-through")}>{i.name}</span>
                      <span className="text-right text-xs tabular-nums text-muted">{i.us}{i.metric && <><br />{i.metric}</>}</span>
                      <button onClick={() => setCheck(i.key, state === "home" ? null : "home")} className={cn("rounded-full border px-2 py-0.5 text-[11px]", state === "home" ? "border-olive bg-olive-soft text-olive-strong" : "border-border text-muted")}>At home</button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
