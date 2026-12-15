"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client/api";
import { SOURCE_LABEL } from "@/lib/client/format";
import { defaultPortion, nutritionForPortion, searchLocalFoods, type FoodResult } from "@/lib/foods/result";
import { formatQuantity } from "@/lib/nutrition/units";
import { cn, kcal } from "@/lib/utils";

const DEBOUNCE_MS = 250;

function dedupe(list: FoodResult[]): FoodResult[] {
  const seen = new Set<string>();
  return list.filter((r) => {
    const k = `${r.name.toLowerCase()}|${r.brand ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Ingredient name input with type-ahead: instant matches from the built-in reference table,
 * then USDA and Open Food Facts results from the server. Picking a result hands the food
 * (per-100 g values) to `onPick`; typing anything else is still allowed.
 */
export function FoodAutocomplete({
  value, onChange, onPick, onBlur, placeholder = "Ingredient", "aria-label": ariaLabel = "Ingredient name",
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (f: FoodResult) => void;
  onBlur?: () => void;
  placeholder?: string;
  "aria-label"?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<FoodResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    ctrl.current?.abort();
    timer.current = null;
    ctrl.current = null;
  }
  useEffect(() => cancel, []);

  /** Instant local matches, then (debounced) USDA and Open Food Facts from the server. */
  function search(text: string) {
    cancel();
    const q = text.trim();
    setActive(-1);
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const local = searchLocalFoods(q);
    setResults(local);
    setLoading(true);
    const c = new AbortController();
    ctrl.current = c;
    timer.current = setTimeout(async () => {
      try {
        const r = await api<{ results: FoodResult[] }>(`/api/foods/search?q=${encodeURIComponent(q)}`);
        if (!c.signal.aborted) setResults(dedupe([...local, ...r.results]).slice(0, 10));
      } catch {
        // Keep the local matches; the user can still type their own food.
      } finally {
        if (!c.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
  }

  function pick(f: FoodResult) {
    cancel();
    setLoading(false);
    setOpen(false);
    setResults([]);
    setActive(-1);
    onPick(f);
  }

  const showList = open && value.trim().length >= 2 && (results.length > 0 || loading);

  return (
    <div className="relative min-w-0 flex-1">
      <Input
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          setOpen(true);
          search(e.target.value);
          onChange(e.target.value);
        }}
        onFocus={() => results.length > 0 && setOpen(true)}
        onBlur={() => {
          setOpen(false);
          onBlur?.();
        }}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(-1, a - 1));
          } else if (e.key === "Enter" && active >= 0 && results[active]) {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul id={listId} role="listbox" aria-label="Food suggestions" className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
          {results.map((f, i) => {
            const portion = defaultPortion(f);
            const n = nutritionForPortion(f, portion.quantity, portion.unit);
            return (
              <li
                key={f.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown keeps focus in the input so blur doesn't close the list first
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(f);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn("cursor-pointer rounded-lg px-2.5 py-1.5 text-sm", i === active && "bg-surface-2")}
              >
                <p className="font-medium">{f.name}{f.brand && <span className="font-normal text-muted"> · {f.brand}</span>}</p>
                <p className="text-xs text-muted">
                  {n ? `${formatQuantity(portion.quantity)} ${portion.unit}${portion.unit === "g" ? "" : ` (${n.grams} g)`}: ${kcal(n.kcal)} kcal · ${n.protein_g} g protein` : `${kcal(f.per100g.kcal)} kcal per 100 g`} · {SOURCE_LABEL[f.source] ?? f.source}
                </p>
              </li>
            );
          })}
          {loading && (
            <li className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-muted" aria-live="polite">
              <Loader2 className="size-3 animate-spin" /> Searching more foods…
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
