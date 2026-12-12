"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { mutate } from "swr";
import {
  Clock, ExternalLink, Globe, LocateFixed, MapPin, Navigation, Phone, Search, SlidersHorizontal, Sparkles, Star, Store, TriangleAlert, UtensilsCrossed,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { ConfidenceBadge } from "@/components/meals/ai-sheets";
import { api, useApi } from "@/lib/client/api";
import type { DayDTO } from "@/lib/client/types";
import { SLOT_LABEL } from "@/lib/client/format";
import { isValidDate } from "@/lib/dates";
import type { Recommendation } from "@/lib/places/recommend";
import { CATEGORIES, formatDistance, priceText, type Place, type TravelMode } from "@/lib/places/types";
import { formatQuantity } from "@/lib/nutrition/units";
import { cn, kcal } from "@/lib/utils";

interface NearbyMeal { id: string; name: string; slot: string; kcal: number; protein_g: number }
interface SearchResult {
  origin: { label: string };
  provider: "google" | "demo";
  date: string;
  meal: NearbyMeal | null;
  budget: { kcal: number; protein_g: number };
  results: { place: Place; recommendations: Recommendation[] }[];
  hidden_by_filters: number;
}
interface MenuResult {
  method: "ai_lookup" | "ai_estimate" | "reference";
  notice: string | null;
  recommendations: Recommendation[];
  skipped: string[];
  item_count: number;
}
interface Status { provider: "google" | "demo" | "off"; ai_menus: boolean }

interface Filters {
  radius_m: number;
  travel_mode: TravelMode;
  open_now: boolean;
  max_price: number | null;
  min_rating: number | null;
  vegetarian: boolean;
  max_kcal: string;
  min_protein_g: string;
}

const RADII_US = [[800, "0.5 mi"], [1600, "1 mi"], [3200, "2 mi"], [8000, "5 mi"], [16000, "10 mi"]] as const;
const RADII_METRIC = [[500, "500 m"], [1000, "1 km"], [3000, "3 km"], [5000, "5 km"], [15000, "15 km"]] as const;

const BASIS: Record<Recommendation["basis"], { label: string; variant: "default" | "sea" | "outline" }> = {
  menu_published: { label: "Published nutrition", variant: "default" },
  menu_estimate: { label: "On the menu · estimated", variant: "sea" },
  typical: { label: "Typical dish · not confirmed", variant: "outline" },
};

function contextFor(place: Place): "restaurant" | "grocery" | "takeout" {
  if (place.types.some((t) => /grocery|supermarket|convenience|market/.test(t))) return "grocery";
  if (place.types.some((t) => /takeaway|takeout/.test(t))) return "takeout";
  return "restaurant";
}

export function ExploreView() {
  const { me } = useMe();
  const q = useSearchParams();
  const qDate = q.get("date");
  const date = qDate && isValidDate(qDate) ? qDate : me.today;
  const [mealId, setMealId] = useState<string | null>(q.get("meal"));
  const units = me.profile?.unit_system ?? "us";
  const radii = units === "us" ? RADII_US : RADII_METRIC;

  const status = useApi<Status>("/api/places/status");
  const day = useApi<DayDTO>(date >= me.today ? `/api/day/${date}` : null);
  const pending = (day.data?.meals ?? []).filter((m) => m.status === "planned");

  const [typed, setTyped] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [cat, setCat] = useState((me.preferences?.preferred_cuisines ?? []).some((c) => /greek/i.test(c)) ? "greek" : "mediterranean");
  const [showFilters, setShowFilters] = useState(false);
  const [f, setF] = useState<Filters>({ radius_m: radii[2][0], travel_mode: "drive", open_now: false, max_price: null, min_rating: null, vegetarian: false, max_kcal: "", min_protein_g: "" });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [open, setOpen] = useState<Place | null>(null);

  async function search(opts: { coords?: { lat: number; lng: number } | null; cat?: string } = {}) {
    const c = opts.coords !== undefined ? opts.coords : coords;
    if (!c && !typed.trim()) {
      toast.error("Share your location or type an address, ZIP code or neighbourhood");
      return;
    }
    setLoading(true);
    try {
      const r = await api<SearchResult>("/api/places/search", {
        body: {
          location: c, query: c ? null : typed.trim(), category: opts.cat ?? cat, radius_m: f.radius_m, open_now: f.open_now, max_price: f.max_price,
          vegetarian: f.vegetarian, min_rating: f.min_rating, travel_mode: f.travel_mode,
          max_kcal: f.max_kcal ? Number(f.max_kcal) : null, min_protein_g: f.min_protein_g ? Number(f.min_protein_g) : null,
          date, meal_id: mealId,
        },
      });
      setResult(r);
      if (!mealId && r.meal) setMealId(r.meal.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      toast.error("Location isn't available in this browser. Type an address instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(c);
        setTyped("");
        void search({ coords: c });
      },
      (err) => {
        setLocating(false);
        toast.error(err.code === err.PERMISSION_DENIED ? "Location permission was declined. Type an address, ZIP code or neighbourhood instead." : "Couldn't get your location. Type an address instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 120_000 },
    );
  }

  const [choosing, setChoosing] = useState<string | null>(null);
  async function choose(rec: Recommendation, place: Place) {
    setChoosing(rec.id);
    const meal = result?.meal ?? null;
    const notes = [`From ${place.name}${place.address ? `, ${place.address}` : ""}.`, ...rec.modifications.map((m) => `Tip: ${m}`), rec.source_label].join("\n");
    try {
      if (meal) {
        await api<DayDTO>(`/api/day/${date}/actions`, {
          body: {
            action: "replace", meal_id: meal.id, source: "nearby", option_id: rec.id.slice(0, 400),
            name: `${rec.item_name} · ${place.name}`.slice(0, 200), instructions: notes, lines: rec.lines,
            nearby: { context: contextFor(place), place_name: place.name, basis: rec.basis, source_url: rec.source_url },
          },
        });
        toast(`${SLOT_LABEL[meal.slot as keyof typeof SLOT_LABEL] ?? "Meal"} replaced. The rest of your day is recalculated.`);
      } else {
        await api<DayDTO>(`/api/day/${date}/actions`, {
          body: {
            action: "log_unplanned", description: `${rec.item_name} · ${place.name}`.slice(0, 200), kcal: rec.totals.kcal, protein_g: rec.totals.protein_g,
            carbs_g: rec.totals.carbs_g, fat_g: rec.totals.fat_g, nutrition_source: rec.nutrition_source, confidence: rec.confidence,
            items: rec.lines.map((l) => ({ ...l, grocery_category: l.grocery_category ?? null })),
          },
        });
        toast("Logged as an extra meal.");
      }
      await mutate(`/api/day/${date}`);
      setOpen(null);
      setResult((r) => (r ? { ...r, meal: null } : r));
      setMealId(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't use that option");
    } finally {
      setChoosing(null);
    }
  }

  const selectedMeal = result?.meal ?? pending.find((m) => m.id === mealId) ?? null;

  if (status.data?.provider === "off") {
    return (
      <div className="space-y-5">
        <Header />
        <EmptyState icon={<MapPin />} title="Find Food Near Me isn't set up yet">
          This feature uses Google Places for real businesses, so it needs a Google Maps API key on the server (<code>GOOGLE_MAPS_API_KEY</code>). Until then, Replace meal → Suggestions on Today offers ideas for restaurants, takeout and grocery stores.
        </EmptyState>
        <Button asChild><Link href="/today">Back to Today</Link></Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Header />

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <UtensilsCrossed className="size-4 text-olive" />
          <p className="text-sm font-medium">Replacing</p>
          <Select aria-label="Meal to replace" className="h-9 w-auto min-w-0 flex-1" value={mealId ?? ""} onChange={(e) => { setMealId(e.target.value || null); setResult(null); }}>
            <option value="">Nothing (log as an extra meal)</option>
            {pending.map((m) => <option key={m.id} value={m.id}>{SLOT_LABEL[m.slot]}: {m.name} ({kcal(m.planned.kcal)} kcal)</option>)}
          </Select>
        </div>
        {result && <p className="text-xs text-muted">About {kcal(result.budget.kcal)} kcal and {Math.round(result.budget.protein_g)} g protein fits {selectedMeal ? "in place of this meal" : "your day"}.</p>}
      </Card>

      <Card className="space-y-3 p-4">
        <Button variant="sea" className="w-full" onClick={locate} loading={locating}><LocateFixed /> Use my current location</Button>
        <div className="flex items-center gap-2 text-xs text-muted"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCoords(null); void search({ coords: null }); }}>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Address, ZIP code or neighbourhood" aria-label="Address, ZIP code or neighbourhood" />
          <Button type="submit" variant="outline" loading={loading && !coords} aria-label="Search"><Search /></Button>
        </form>
        <p className="text-[11px] text-muted">Your location is asked for only when you tap the button, rounded to about 100 m, used for this search, and never saved. Only the location and the kind of place go to Google, never your health or food data.</p>
      </Card>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Kind of place">
        {CATEGORIES.map((c) => (
          <button key={c.id} aria-pressed={cat === c.id} onClick={() => { setCat(c.id); if (coords || typed.trim()) void search({ cat: c.id }); }}
            className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium", cat === c.id ? "border-olive bg-olive-soft text-olive-strong" : "border-border bg-surface hover:bg-surface-2")}>
            {c.label}
          </button>
        ))}
      </div>

      <div>
        <Button variant="ghost" size="sm" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><SlidersHorizontal /> Filters</Button>
        {showFilters && (
          <Card className="mt-2 grid grid-cols-2 gap-3 p-4">
            <Field label="Distance"><Select value={f.radius_m} onChange={(e) => setF({ ...f, radius_m: Number(e.target.value) })}>{radii.map(([v, l]) => <option key={v} value={v}>Within {l}</option>)}</Select></Field>
            <Field label="Travel"><Select value={f.travel_mode} onChange={(e) => setF({ ...f, travel_mode: e.target.value as TravelMode })}><option value="drive">Driving</option><option value="walk">Walking</option></Select></Field>
            <Field label="Price"><Select value={f.max_price ?? ""} onChange={(e) => setF({ ...f, max_price: e.target.value ? Number(e.target.value) : null })}><option value="">Any price</option><option value="1">$</option><option value="2">Up to $$</option><option value="3">Up to $$$</option></Select></Field>
            <Field label="Rating"><Select value={f.min_rating ?? ""} onChange={(e) => setF({ ...f, min_rating: e.target.value ? Number(e.target.value) : null })}><option value="">Any rating</option><option value="4">4.0 and up</option><option value="4.5">4.5 and up</option></Select></Field>
            <Field label="Max calories"><Input inputMode="numeric" value={f.max_kcal} onChange={(e) => setF({ ...f, max_kcal: e.target.value.replace(/\D/g, "") })} placeholder="Any" /></Field>
            <Field label="Min protein (g)"><Input inputMode="numeric" value={f.min_protein_g} onChange={(e) => setF({ ...f, min_protein_g: e.target.value.replace(/\D/g, "") })} placeholder="Any" /></Field>
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--olive)]" checked={f.open_now} onChange={(e) => setF({ ...f, open_now: e.target.checked })} /> Open now</label>
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--olive)]" checked={f.vegetarian} onChange={(e) => setF({ ...f, vegetarian: e.target.checked })} /> Has vegetarian options</label>
            <p className="col-span-2 text-xs text-muted">Your allergies and “never suggest” foods are always filtered out.</p>
            <Button className="col-span-2" onClick={() => search()} loading={loading}>Apply filters</Button>
          </Card>
        )}
      </div>

      {loading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>}

      {!loading && result && (
        <div className="space-y-3">
          {result.provider === "demo" && (
            <p className="flex gap-2 rounded-xl bg-terracotta-soft p-3 text-sm text-terracotta"><TriangleAlert className="mt-0.5 size-4 shrink-0" /> Sample data for local development. These places are made up; add a Google Maps API key for real businesses.</p>
          )}
          <p className="text-xs text-muted">Near {result.origin.label}. {result.results.length} place{result.results.length === 1 ? "" : "s"}{result.hidden_by_filters ? `, ${result.hidden_by_filters} hidden by filters` : ""}.</p>
          {result.results.length === 0 && <EmptyState icon={<Store />} title="Nothing found nearby">Try a larger distance, another kind of place, or fewer filters.</EmptyState>}
          {result.results.map(({ place, recommendations }) => (
            <Card key={place.id} className="space-y-3 p-4">
              <PlaceHeader place={place} units={units} />
              {recommendations.map((r) => <RecCard key={r.id} rec={r} busy={choosing === r.id} onChoose={() => choose(r, place)} cta={result.meal ? "Use instead" : "Log it"} />)}
              {recommendations.length === 0 && <p className="text-xs text-muted">No typical dish here fits your filters and preferences. Open the menu to check.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setOpen(place)}>Menu and details</Button>
                <Button size="sm" variant="ghost" asChild><a href={place.directions_url} target="_blank" rel="noopener noreferrer"><Navigation /> Directions</a></Button>
              </div>
            </Card>
          ))}
          {result.provider === "google" && <p className="text-center text-[11px] text-muted">Places data from Google Maps</p>}
        </div>
      )}

      {!loading && !result && (
        <EmptyState icon={<MapPin />} title="Find a meal that fits, nearby">
          Share your location or type where you are. You&apos;ll see real places with dishes sized to your plan, and you choose whether to use one.
        </EmptyState>
      )}

      {open && result && (
        <PlaceSheet place={open} units={units} date={date} mealId={result.meal?.id ?? null} aiMenus={Boolean(status.data?.ai_menus)} filters={f}
          ctaLabel={result.meal ? "Use instead" : "Log it"} choosing={choosing} onChoose={(r) => choose(r, open)} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

function Header() {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Explore</p>
      <h1 className="font-display text-3xl font-semibold">Find food near me</h1>
      <p className="mt-1 text-sm text-muted">Real places nearby, with options that fit what&apos;s left of your day.</p>
    </div>
  );
}

function PlaceHeader({ place, units, hideName = false }: { place: Place; units: "us" | "metric"; hideName?: boolean }) {
  const price = place.price_range ?? priceText(place.price_level);
  return (
    <div>
      <div className="flex items-start gap-2">
        <div className="flex-1">
          {!hideName && <p className="font-semibold leading-tight">{place.name}</p>}
          <p className="text-xs text-muted">{hideName ? place.address ?? "" : `${place.type_label ?? "Place"}${place.address ? ` · ${place.address}` : ""}`}</p>
        </div>
        {place.demo && <Badge variant="warn">Sample</Badge>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1"><MapPin className="size-3 text-sea" />{formatDistance(place.distance_m, units)}</span>
        {place.travel && <span className="inline-flex items-center gap-1"><Clock className="size-3 text-sea" />{place.travel.source === "estimate" ? "about " : ""}{place.travel.minutes} min {place.travel.mode === "walk" ? "walk" : "drive"}{place.travel.source === "estimate" ? " (estimated)" : ""}</span>}
        <span>{place.open_now === true ? <span className="text-olive">Open now</span> : place.open_now === false ? <span className="text-terracotta">Closed now</span> : <span className="text-muted">Hours unavailable</span>}</span>
        <span className="inline-flex items-center gap-1">{place.rating != null ? <><Star className="size-3 fill-current text-amber-500" />{place.rating.toFixed(1)}{place.rating_count ? ` (${place.rating_count})` : ""}</> : <span className="text-muted">No rating</span>}</span>
        <span>{price ?? <span className="text-muted">Price unavailable</span>}</span>
      </div>
    </div>
  );
}

function RecCard({ rec, busy, onChoose, cta }: { rec: Recommendation; busy: boolean; onChoose: () => void; cta: string }) {
  const b = BASIS[rec.basis];
  return (
    <div className="space-y-1.5 rounded-2xl bg-surface-2 p-3">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm font-semibold">{rec.item_name}</p>
        <div className="text-right text-xs">
          <p className="font-semibold">{kcal(rec.totals.kcal)} kcal</p>
          <p className="text-muted">{rec.totals.protein_g} g protein</p>
        </div>
      </div>
      <p className="text-xs text-muted">{rec.reason}{rec.price ? ` · ${rec.price} on the menu` : " · price: check the menu"}</p>
      {rec.basis === "typical" && <p className="text-xs text-muted">{rec.lines.map((l) => `${formatQuantity(l.quantity)} ${l.unit} ${l.name}`).join(" · ")}</p>}
      {rec.modifications.length > 0 && <ul className="list-disc pl-4 text-xs">{rec.modifications.map((m) => <li key={m}>{m}</li>)}</ul>}
      <p className="text-[11px] text-muted">{rec.source_label}{rec.source_url && <> <a className="underline" href={rec.source_url} target="_blank" rel="noopener noreferrer">Source</a></>}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={b.variant}>{b.label}</Badge>
        <ConfidenceBadge c={rec.confidence} />
        <Button size="sm" className="ml-auto" loading={busy} onClick={onChoose}>{cta}</Button>
      </div>
    </div>
  );
}

function PlaceSheet({ place, units, date, mealId, aiMenus, filters, ctaLabel, choosing, onChoose, onClose }: {
  place: Place; units: "us" | "metric"; date: string; mealId: string | null; aiMenus: boolean; filters: Filters;
  ctaLabel: string; choosing: string | null; onChoose: (r: Recommendation) => void; onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"lookup" | "text" | null>(null);
  const [menu, setMenu] = useState<MenuResult | null>(null);
  const today = useMemo(() => {
    const d = new Date().toLocaleDateString("en-US", { weekday: "long" });
    return place.hours?.find((h) => h.startsWith(d)) ?? null;
  }, [place.hours]);

  async function run(kind: "lookup" | "text") {
    setBusy(kind);
    try {
      setMenu(await api<MenuResult>("/api/places/menu", {
        body: {
          place, lookup: kind === "lookup", text: kind === "text" ? text : null, date, meal_id: mealId,
          max_kcal: filters.max_kcal ? Number(filters.max_kcal) : null, min_protein_g: filters.min_protein_g ? Number(filters.min_protein_g) : null,
        },
      }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read the menu");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={place.name} description={place.type_label ?? undefined}>
      <div className="space-y-4">
        <PlaceHeader place={place} units={units} hideName />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="sea" asChild><a href={place.directions_url} target="_blank" rel="noopener noreferrer"><Navigation /> Directions</a></Button>
          {place.website ? <Button size="sm" variant="outline" asChild><a href={place.website} target="_blank" rel="noopener noreferrer"><Globe /> Menu or website</a></Button> : <Badge variant="muted">No website listed</Badge>}
          {place.maps_url && <Button size="sm" variant="ghost" asChild><a href={place.maps_url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Google Maps</a></Button>}
          {place.phone && <Button size="sm" variant="ghost" asChild><a href={`tel:${place.phone}`}><Phone /> {place.phone}</a></Button>}
        </div>
        <div className="text-xs">
          <p className="font-medium">Opening hours</p>
          {place.hours ? (
            <ul className="mt-1 space-y-0.5 text-muted">{place.hours.map((h) => <li key={h} className={cn(h === today && "font-medium text-foreground")}>{h}</li>)}</ul>
          ) : <p className="text-muted">Not available.</p>}
          {(place.takeout || place.delivery || place.dine_in) && <p className="mt-1 text-muted">{[place.dine_in && "Dine-in", place.takeout && "Takeout", place.delivery && "Delivery"].filter(Boolean).join(" · ")}</p>}
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <p className="font-medium">What to order</p>
          <p className="text-xs text-muted">Google doesn&apos;t provide menus, so the app never guesses this place&apos;s dishes or prices. {aiMenus ? "Look the menu up online (every item links to its source) or paste it." : "Paste the menu (from the website or a photo of the board) and the app estimates each item."}</p>
          {aiMenus && !place.demo && <Button size="sm" variant="outline" onClick={() => run("lookup")} loading={busy === "lookup"}><Sparkles /> Look up the menu online</Button>}
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Paste the menu"
            placeholder={"Paste menu items, one per line, e.g.\nChicken souvlaki plate – rice, salad, tzatziki $15.95\nGreek salad with grilled salmon $17"} />
          <Button size="sm" onClick={() => run("text")} loading={busy === "text"} disabled={text.trim().length < 3}>Estimate these items</Button>
          {menu && (
            <div className="space-y-2">
              {menu.notice && <p className="text-xs text-muted">{menu.notice}</p>}
              {menu.recommendations.map((r) => <RecCard key={r.id} rec={r} busy={choosing === r.id} onChoose={() => onChoose(r)} cta={ctaLabel} />)}
              {menu.item_count > 0 && menu.recommendations.length === 0 && <p className="text-xs text-muted">None of these items fit your preferences and filters.</p>}
              {menu.skipped.length > 0 && <p className="text-xs text-muted">Couldn&apos;t estimate: {menu.skipped.slice(0, 6).join(", ")}{menu.skipped.length > 6 ? "…" : ""}. Add a short description, or log it from Today with your own numbers.</p>}
            </div>
          )}
        </div>
        <p className="text-[11px] text-muted">Estimates vary by kitchen and portion. Check allergens with staff.</p>
      </div>
    </Sheet>
  );
}
