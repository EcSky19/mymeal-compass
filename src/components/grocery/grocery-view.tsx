"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, ShoppingBasket, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import { toast } from "@/components/ui/toast";

interface GroceryState { week_start: string; checks: Record<string, "bought" | "home">; people: number; store: StoreId | null; updated_at: string | null }
import type { DayDTO } from "@/lib/client/types";
import { addDays, formatShortDate, weekStart } from "@/lib/dates";
import { buildGroceryList, GROCERY_LABEL } from "@/lib/nutrition/grocery";
import { STORE_IDS, STORES, type StoreId } from "@/lib/stores/profiles";
import { listFingerprint, tailorList, type StoreMatch, type TailoredItem } from "@/lib/stores/tailor";
import { cn } from "@/lib/utils";

export function GroceryView() {
  const { me } = useMe();
  const [start, setStart] = useState(weekStart(me.today));
  const [people, setPeople] = useState("1");
  const { data } = useApi<{ days: DayDTO[] }>(`/api/week/${start}`);
  const { data: saved } = useApi<GroceryState>(`/api/grocery/${start}`);
  const [checks, setChecks] = useState<Record<string, "bought" | "home">>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [store, setStore] = useState<StoreId | null>(null);
  const [storeLoaded, setStoreLoaded] = useState(false);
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
    if (!storeLoaded) { setStoreLoaded(true); setStore(saved.store); }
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

  const changeStore = (v: string) => {
    const next = (STORE_IDS as string[]).includes(v) ? (v as StoreId) : null;
    setStore(next);
    api("/api/grocery/store", { method: "PUT", body: { store: next } }).catch(() => toast.error("Couldn't save your store. It will reset next time."));
  };

  // AI matches for the chosen store, fetched once per store and list (the server caches them too).
  const [ai, setAi] = useState<{ id: string; matches: StoreMatch[]; state: "done" | "off" | "error" } | null>(null);
  const flatItems = useMemo(() => (list ?? []).flatMap((g) => g.items), [list]);
  const aiId = store && flatItems.length ? listFingerprint(store, flatItems) : null;
  useEffect(() => {
    if (!store || !aiId) return;
    let cancelled = false;
    const t = setTimeout(() => {
      api<{ ai: boolean; matches: StoreMatch[] }>(`/api/grocery/${start}/store`, {
        method: "POST", body: { store, items: flatItems.map(({ key, name, us, metric }) => ({ key, name, us, metric })) },
      })
        .then((r) => { if (!cancelled) setAi({ id: aiId, matches: r.matches, state: r.ai ? "done" : "off" }); })
        .catch(() => { if (!cancelled) setAi({ id: aiId, matches: [], state: "error" }); });
    }, 600); // wait for typing in "People eating" to settle
    return () => { cancelled = true; clearTimeout(t); };
    // flatItems is captured via aiId, which changes whenever the items do
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, aiId, start]);
  const aiNow = !aiId ? null : ai && ai.id === aiId ? ai : { id: aiId, matches: undefined, state: "loading" as const };
  const aiMatches = aiNow?.matches;
  const tailored = useMemo(() => (store && list ? tailorList(store, list, aiMatches) : null), [store, list, aiMatches]);
  const profile = store ? STORES[store] : null;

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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm">People eating <Input className="h-8 w-16" inputMode="numeric" value={people} onChange={(e) => changePeople(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm">Shop at
          <Select className="h-8 w-64 max-w-full" value={store ?? ""} onChange={(e) => changeStore(e.target.value)} aria-label="Store">
            <option value="">Any store</option>
            {STORE_IDS.map((id) => <option key={id} value={id}>{STORES[id].name}</option>)}
          </Select>
        </label>
      </div>
      {profile && list && list.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-2 p-3 text-sm">
          <p>{profile.note}</p>
          <p className="mt-1 text-xs text-muted">
            {aiNow?.state === "loading" ? <><Sparkles className="mr-1 inline size-3.5 animate-pulse" />Matching items to {profile.name} products…</>
              : aiNow?.state === "done" ? <>Sections, products and pack sizes are typical for {profile.name}, suggested by AI from general knowledge. They are not live stock or prices, so use the search links to check.</>
              : aiNow?.state === "error" ? <>Couldn&apos;t match products right now, so this shows the usual sections at {profile.name}{profile.bulk ? " and typical bulk packs" : ""} only.</>
              : <>Sorted into the usual sections at {profile.name}{profile.bulk ? " with typical bulk packs" : ""}. Layout and packs vary by store, so use the search links to check.</>}
          </p>
        </div>
      )}
      {!list ? <Skeleton className="h-60" /> : list.length === 0 ? (
        <EmptyState icon={<ShoppingBasket />} title="Nothing to buy">No upcoming planned meals this week.</EmptyState>
      ) : tailored && profile ? (
        <div className="grid gap-3 md:grid-cols-2">
          {tailored.sections.map((sec) => (
            <Card key={sec.id} className="p-4">
              <h2 className="font-semibold">{sec.label}</h2>
              <ul className="mt-2 divide-y divide-border">
                {sec.items.map((i) => <StoreRow key={i.key} item={i} storeName={profile.name} state={checks[i.key]} onCheck={(v) => setCheck(i.key, v)} />)}
              </ul>
            </Card>
          ))}
        </div>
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

function StoreRow({ item: i, storeName, state, onCheck }: { item: TailoredItem; storeName: string; state?: "bought" | "home"; onCheck: (v: "bought" | "home" | null) => void }) {
  const pack = i.pack ? `Typical pack: ${i.pack}${i.packs ? ` · buy ${i.packs}` : ""}` : null;
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 accent-[var(--olive)]" checked={state === "bought"} onChange={(e) => onCheck(e.target.checked ? "bought" : null)} aria-label={`Bought ${i.name}`} />
      <div className={cn("min-w-0 flex-1", state && "text-muted line-through")}>
        <div className="flex flex-wrap items-center gap-x-2">
          <span>{i.name}</span>
          {i.availability === "check" && <span className="rounded-full bg-surface-2 px-1.5 text-[10px] text-muted">may not be stocked</span>}
          {i.availability === "unlikely" && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">usually not carried</span>}
        </div>
        {i.availability === "unlikely" && i.swap && <p className="text-xs text-muted">Try instead: {i.swap}</p>}
        {i.product && <p className="text-xs text-muted">Look for: {i.product}</p>}
        {pack && <p className="text-xs text-muted">{pack}</p>}
        {i.note && <p className="text-xs text-muted">{i.note}</p>}
      </div>
      <span className="text-right text-xs tabular-nums text-muted">{i.us}{i.metric && <><br />{i.metric}</>}</span>
      <div className="flex flex-col items-end gap-1">
        <button onClick={() => onCheck(state === "home" ? null : "home")} className={cn("rounded-full border px-2 py-0.5 text-[11px]", state === "home" ? "border-olive bg-olive-soft text-olive-strong" : "border-border text-muted")}>At home</button>
        <a href={i.searchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[11px] text-olive hover:underline" aria-label={`Search ${storeName} for ${i.name}`}>Search <ExternalLink className="size-3" /></a>
      </div>
    </li>
  );
}

