import "server-only";
import { env } from "../env";
import { HttpError } from "../api";
import {
  PRICE_LEVELS, coarse, directionsUrl, estimateTravel, haversine,
  type Category, type LatLng, type Place, type TravelMode,
} from "./types";
import { demoPlaces, demoGeocode } from "./demo";

const TIMEOUT_MS = 6000;

/** Demo data is allowed only for local development, and is labelled everywhere it appears. */
export function placesMode(): "google" | "demo" | "off" {
  if (env.googleMapsApiKey) return "google";
  if (process.env.PLACES_DEMO === "1" && env.authMode === "dev" && process.env.NODE_ENV !== "production") return "demo";
  return "off";
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Google Places error", res.status, body.slice(0, 300));
      throw new HttpError(502, res.status === 403 ? "Google Places refused the request. Check that the API key allows Places API (New)." : "Google Places isn't responding right now. Try again in a moment.");
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "Couldn't reach Google Places. Check your connection and try again.");
  } finally {
    clearTimeout(t);
  }
}

/** Turn a typed address, ZIP code or neighbourhood into coordinates. Only the typed text is sent. */
export async function geocode(query: string): Promise<{ location: LatLng; label: string }> {
  const q = query.trim().slice(0, 200);
  if (!q) throw new HttpError(400, "Type an address, ZIP code or neighbourhood");
  const mode = placesMode();
  if (mode === "demo") return demoGeocode(q);
  if (mode === "off") throw new HttpError(422, "Find Food Near Me needs a Google Maps API key on the server.", "needs_places");
  const data = await call<{ places?: { formattedAddress?: string; location?: { latitude: number; longitude: number } }[] }>(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: { "content-type": "application/json", "X-Goog-Api-Key": env.googleMapsApiKey, "X-Goog-FieldMask": "places.formattedAddress,places.location" },
      body: JSON.stringify({ textQuery: q, pageSize: 1 }),
    },
  );
  const p = data.places?.[0];
  if (!p?.location) throw new HttpError(404, "Couldn't find that place. Try a full address or a ZIP code.");
  return { location: { lat: p.location.latitude, lng: p.location.longitude }, label: p.formattedAddress ?? q };
}

const FIELDS = [
  "places.id", "places.displayName", "places.formattedAddress", "places.shortFormattedAddress", "places.location", "places.rating",
  "places.userRatingCount", "places.priceLevel", "places.priceRange", "places.currentOpeningHours", "places.regularOpeningHours",
  "places.websiteUri", "places.googleMapsUri", "places.nationalPhoneNumber", "places.types", "places.primaryTypeDisplayName",
  "places.takeout", "places.delivery", "places.dineIn", "places.servesVegetarianFood", "routingSummaries",
].join(",");

interface GPlace {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRange?: { startPrice?: GMoney; endPrice?: GMoney };
  currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
  regularOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
  websiteUri?: string;
  googleMapsUri?: string;
  nationalPhoneNumber?: string;
  types?: string[];
  primaryTypeDisplayName?: { text?: string };
  takeout?: boolean;
  delivery?: boolean;
  dineIn?: boolean;
  servesVegetarianFood?: boolean;
}
interface GMoney { currencyCode?: string; units?: string }
interface GRouting { legs?: { duration?: string; distanceMeters?: number }[] }

function money(m?: GMoney): string | null {
  if (!m?.units) return null;
  const sym = m.currencyCode === "USD" || !m.currencyCode ? "$" : `${m.currencyCode} `;
  return `${sym}${m.units}`;
}

export function normalizeGooglePlace(g: GPlace, origin: LatLng, routing: GRouting | undefined, mode: TravelMode): Place | null {
  if (!g.id || !g.location || !g.displayName?.text) return null;
  const location = { lat: g.location.latitude, lng: g.location.longitude };
  const distance_m = haversine(origin, location);
  const leg = routing?.legs?.[0];
  const secs = leg?.duration ? Number(leg.duration.replace(/s$/, "")) : NaN;
  const travel = Number.isFinite(secs) && leg?.distanceMeters != null
    ? { minutes: Math.max(1, Math.round(secs / 60)), distance_m: leg.distanceMeters, mode, source: "google" as const }
    : estimateTravel(distance_m, mode);
  const start = money(g.priceRange?.startPrice);
  const end = money(g.priceRange?.endPrice);
  const hours = g.currentOpeningHours ?? g.regularOpeningHours;
  return {
    id: g.id,
    name: g.displayName.text,
    address: g.formattedAddress ?? g.shortFormattedAddress ?? null,
    location,
    distance_m,
    travel,
    rating: g.rating ?? null,
    rating_count: g.userRatingCount ?? null,
    price_level: g.priceLevel && g.priceLevel in PRICE_LEVELS ? PRICE_LEVELS[g.priceLevel] : null,
    price_range: start && end ? `${start}–${end.replace(/^\$/, "")}` : start ? `from ${start}` : null,
    open_now: g.currentOpeningHours?.openNow ?? null,
    hours: hours?.weekdayDescriptions ?? null,
    website: safeUrl(g.websiteUri),
    maps_url: safeUrl(g.googleMapsUri),
    directions_url: directionsUrl({ name: g.displayName.text, location, id: g.id }, mode),
    phone: g.nationalPhoneNumber ?? null,
    types: g.types ?? [],
    type_label: g.primaryTypeDisplayName?.text ?? null,
    takeout: g.takeout ?? null,
    delivery: g.delivery ?? null,
    dine_in: g.dineIn ?? null,
    vegetarian: g.servesVegetarianFood ?? null,
  };
}

export function safeUrl(u?: string | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export interface SearchInput {
  center: LatLng;
  category: Category;
  radius_m: number;
  open_now: boolean;
  max_price: number | null;
  mode: TravelMode;
}

/**
 * Nearby search. Sends only rounded coordinates, the category text and filters to Google;
 * never anything about the user's health, targets or preferences.
 */
export async function searchPlaces(input: SearchInput): Promise<{ places: Place[]; provider: "google" | "demo" }> {
  const mode = placesMode();
  if (mode === "off") throw new HttpError(422, "Find Food Near Me needs a Google Maps API key on the server.", "needs_places");
  const origin = coarse(input.center);
  if (mode === "demo") return { places: demoPlaces(origin, input.category, input.mode), provider: "demo" };
  const body: Record<string, unknown> = {
    textQuery: input.category.query,
    pageSize: 20,
    rankPreference: "DISTANCE",
    locationBias: { circle: { center: { latitude: origin.lat, longitude: origin.lng }, radius: Math.min(50_000, input.radius_m) } },
    routingParameters: { origin: { latitude: origin.lat, longitude: origin.lng }, travelMode: input.mode === "walk" ? "WALK" : "DRIVE" },
  };
  if (input.open_now) body.openNow = true;
  if (input.max_price != null) body.priceLevels = Object.entries(PRICE_LEVELS).filter(([, v]) => v >= 1 && v <= input.max_price!).map(([k]) => k);
  const data = await call<{ places?: GPlace[]; routingSummaries?: GRouting[] }>("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Goog-Api-Key": env.googleMapsApiKey, "X-Goog-FieldMask": FIELDS },
    body: JSON.stringify(body),
  });
  const places = (data.places ?? [])
    .map((g, i) => normalizeGooglePlace(g, origin, data.routingSummaries?.[i], input.mode))
    .filter((p): p is Place => p !== null);
  return { places, provider: "google" };
}
