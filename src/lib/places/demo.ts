/**
 * Local-development sample places (PLACES_DEMO=1 with AUTH_MODE=dev only).
 * Every name says "Sample" and every place is flagged demo, so the UI labels it as
 * made-up test data. Production never uses this file.
 */
import { directionsUrl, estimateTravel, haversine, type Category, type LatLng, type Place, type TravelMode } from "./types";

const SAMPLES: Record<Category["kind"], { name: string; types: string[]; label: string; price: number }[]> = {
  restaurant: [
    { name: "Sample Mediterranean Grill", types: ["mediterranean_restaurant", "restaurant"], label: "Mediterranean restaurant", price: 2 },
    { name: "Sample Greek Taverna", types: ["greek_restaurant", "restaurant"], label: "Greek restaurant", price: 2 },
    { name: "Sample Turkish Kebab House", types: ["turkish_restaurant", "restaurant"], label: "Turkish restaurant", price: 1 },
    { name: "Sample Salad & Bowl Bar", types: ["restaurant", "fast_food_restaurant"], label: "Fast casual restaurant", price: 1 },
  ],
  grocery: [
    { name: "Sample Neighborhood Market", types: ["grocery_store"], label: "Grocery store", price: 1 },
    { name: "Sample Supermarket", types: ["supermarket"], label: "Supermarket", price: 1 },
  ],
  deli: [{ name: "Sample Corner Deli", types: ["deli", "sandwich_shop"], label: "Deli", price: 1 }],
  takeout: [
    { name: "Sample Takeout Kitchen", types: ["meal_takeaway", "restaurant"], label: "Takeout restaurant", price: 1 },
    { name: "Sample Burrito Bowl Co.", types: ["mexican_restaurant", "meal_takeaway"], label: "Mexican restaurant", price: 1 },
  ],
};

export function demoPlaces(origin: LatLng, cat: Category, mode: TravelMode): Place[] {
  return SAMPLES[cat.kind].map((s, i) => {
    const location = { lat: origin.lat + 0.003 * (i + 1), lng: origin.lng + 0.002 * (i % 2 ? -1 : 1) * (i + 1) };
    const distance_m = haversine(origin, location);
    return {
      id: `demo-${cat.kind}-${i}`,
      name: s.name,
      address: "Sample address (demo data)",
      location,
      distance_m,
      travel: estimateTravel(distance_m, mode),
      rating: null,
      rating_count: null,
      price_level: s.price,
      price_range: null,
      open_now: null,
      hours: null,
      website: null,
      maps_url: null,
      directions_url: directionsUrl({ name: s.name, location }, mode),
      phone: null,
      types: s.types,
      type_label: s.label,
      takeout: true,
      delivery: null,
      dine_in: cat.kind === "restaurant" ? true : null,
      vegetarian: null,
      demo: true,
    };
  });
}

export function demoGeocode(query: string): { location: LatLng; label: string } {
  return { location: { lat: 40.758, lng: -73.986 }, label: `${query} (demo location)` };
}
