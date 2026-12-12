/**
 * Find Food Near Me: shared types and pure helpers (no I/O).
 * Places come only from a real provider (Google Places) or, in local development only,
 * from clearly labelled demo data. Nothing here invents a business or its details.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export type TravelMode = "walk" | "drive";

export interface Travel {
  minutes: number;
  distance_m: number;
  mode: TravelMode;
  /** "google" = routed by Google; "estimate" = from straight-line distance, labelled as such. */
  source: "google" | "estimate";
}

export interface Place {
  id: string;
  name: string;
  address: string | null;
  location: LatLng;
  distance_m: number;
  travel: Travel | null;
  rating: number | null;
  rating_count: number | null;
  /** 0 free … 4 very expensive, as reported by Google; null when unknown. */
  price_level: number | null;
  /** Google's typical price range text, e.g. "$10–20"; null when unknown. */
  price_range: string | null;
  open_now: boolean | null;
  hours: string[] | null;
  website: string | null;
  maps_url: string | null;
  directions_url: string;
  phone: string | null;
  types: string[];
  type_label: string | null;
  takeout: boolean | null;
  delivery: boolean | null;
  dine_in: boolean | null;
  vegetarian: boolean | null;
  /** Local development sample data, never shown in production. */
  demo?: boolean;
}

export interface Category {
  id: string;
  label: string;
  query: string;
  kind: "restaurant" | "grocery" | "deli" | "takeout";
}

export const CATEGORIES: Category[] = [
  { id: "mediterranean", label: "Mediterranean", query: "mediterranean restaurant", kind: "restaurant" },
  { id: "greek", label: "Greek", query: "greek restaurant", kind: "restaurant" },
  { id: "turkish", label: "Turkish", query: "turkish restaurant", kind: "restaurant" },
  { id: "healthy", label: "Healthy fast-casual", query: "healthy fast casual restaurant salad bowl", kind: "restaurant" },
  { id: "restaurants", label: "Any restaurant", query: "restaurant", kind: "restaurant" },
  { id: "grocery", label: "Grocery stores", query: "grocery store", kind: "grocery" },
  { id: "supermarket", label: "Supermarkets", query: "supermarket", kind: "grocery" },
  { id: "deli", label: "Delis", query: "deli", kind: "deli" },
  { id: "takeout", label: "Takeout", query: "takeout food", kind: "takeout" },
];

export function category(id: string): Category | null {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

const R = 6_371_000;
/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * Coordinates are rounded to 3 decimals (about 110 m) before they leave the server,
 * which is plenty for "near me" and avoids sending a precise position.
 */
export function coarse(p: LatLng): LatLng {
  return { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 };
}

export function validLatLng(p: LatLng): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

/**
 * Travel time from straight-line distance, used only when Google's routing isn't returned.
 * Streets are longer than a straight line (×1.3); walking ~80 m/min, city driving ~400 m/min plus 3 min.
 */
export function estimateTravel(distance_m: number, mode: TravelMode): Travel {
  const road = distance_m * 1.3;
  const minutes = mode === "walk" ? road / 80 : road / 400 + 3;
  return { minutes: Math.max(1, Math.round(minutes)), distance_m: Math.round(road), mode, source: "estimate" };
}

export function directionsUrl(p: { name: string; location: LatLng; id?: string | null }, mode: TravelMode = "drive"): string {
  const q = new URLSearchParams({
    api: "1",
    destination: `${p.location.lat},${p.location.lng}`,
    travelmode: mode === "walk" ? "walking" : "driving",
  });
  if (p.id && !p.id.startsWith("demo-")) q.set("destination_place_id", p.id);
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

export const PRICE_LEVELS: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

export function priceText(level: number | null): string | null {
  if (level == null) return null;
  return level === 0 ? "Free" : "$".repeat(level);
}

export function formatDistance(m: number, units: "us" | "metric"): string {
  if (units === "us") {
    const mi = m / 1609.34;
    return mi < 0.1 ? `${Math.round(m * 3.281)} ft` : `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
  }
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export interface PlaceFilters {
  radius_m: number;
  open_now: boolean;
  max_price: number | null; // 1–4
  vegetarian: boolean;
  min_rating: number | null;
}

/** Filters applied after the provider returns results (the provider pre-filters where it can). */
export function filterPlaces(places: Place[], f: PlaceFilters): Place[] {
  return places
    .filter((p) => p.distance_m <= f.radius_m)
    .filter((p) => !f.open_now || p.open_now === true)
    .filter((p) => f.max_price == null || p.price_level == null || p.price_level <= f.max_price)
    .filter((p) => !f.vegetarian || p.vegetarian !== false)
    .filter((p) => f.min_rating == null || (p.rating ?? 0) >= f.min_rating);
}
