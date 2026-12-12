import { describe, expect, it } from "vitest";
import { coarse, directionsUrl, estimateTravel, filterPlaces, formatDistance, haversine, type Place } from "../types";
import { menuRecommendations, orderTips, parseMenuText, typicalMealIds, typicalRecommendations, type MenuItem } from "../recommend";
import { normalizeGooglePlace } from "../google";
import { lookupMenuWithAI } from "@/lib/ai/menu";
import { checkMeal } from "@/lib/nutrition/allergens";

const origin = { lat: 40.7484, lng: -73.9857 };
const place = (over: Partial<Place> = {}): Place => ({
  id: "p1", name: "Test Taverna", address: "1 Main St", location: { lat: 40.751, lng: -73.985 }, distance_m: 300,
  travel: null, rating: 4.5, rating_count: 120, price_level: 2, price_range: null, open_now: true, hours: null,
  website: "https://taverna.example/", maps_url: null, directions_url: "https://www.google.com/maps/dir/?api=1", phone: null,
  types: ["greek_restaurant", "restaurant"], type_label: "Greek restaurant", takeout: true, delivery: null, dine_in: true, vegetarian: true, ...over,
});
const prefs = { allergens: [] as string[], excluded_ingredients: ["Turkey breast"], liked_foods: ["Salmon"] };
const input = { budget: { kcal: 600, protein_g: 40 }, slot: "dinner" as const, prefs };

describe("geo helpers", () => {
  it("measures distance and rounds coordinates to about 100 m", () => {
    expect(haversine(origin, { lat: 40.7584, lng: -73.9857 })).toBeGreaterThan(1100);
    expect(haversine(origin, { lat: 40.7584, lng: -73.9857 })).toBeLessThan(1120);
    expect(coarse({ lat: 40.748441, lng: -73.985664 })).toEqual({ lat: 40.748, lng: -73.986 });
  });

  it("estimates travel time from distance when Google doesn't route", () => {
    expect(estimateTravel(800, "walk")).toEqual({ minutes: 13, distance_m: 1040, mode: "walk", source: "estimate" });
    expect(estimateTravel(5000, "drive").minutes).toBe(19);
  });

  it("formats distance and builds a directions link without sending anything personal", () => {
    expect(formatDistance(1609, "us")).toBe("1.0 mi");
    expect(formatDistance(450, "metric")).toBe("450 m");
    const u = new URL(directionsUrl({ name: "X", location: { lat: 1, lng: 2 }, id: "ChIJ123" }, "walk"));
    expect(u.searchParams.get("destination")).toBe("1,2");
    expect(u.searchParams.get("destination_place_id")).toBe("ChIJ123");
    expect(u.searchParams.get("travelmode")).toBe("walking");
  });

  it("filters by distance, opening, price, rating and vegetarian options", () => {
    const ps = [place(), place({ id: "far", distance_m: 9000 }), place({ id: "closed", open_now: false }), place({ id: "pricey", price_level: 4 }), place({ id: "meh", rating: 3.2 }), place({ id: "noveg", vegetarian: false })];
    const ids = filterPlaces(ps, { radius_m: 3000, open_now: true, max_price: 2, vegetarian: true, min_rating: 4 }).map((p) => p.id);
    expect(ids).toEqual(["p1"]);
    // Unknown values are not treated as failing a filter, except "open now".
    expect(filterPlaces([place({ price_level: null, open_now: null })], { radius_m: 3000, open_now: false, max_price: 1, vegetarian: false, min_rating: null })).toHaveLength(1);
  });
});

describe("Google Places normalisation", () => {
  it("keeps only what Google returned, and uses its routing when present", () => {
    const p = normalizeGooglePlace({
      id: "ChIJabc", displayName: { text: "Real Grill" }, formattedAddress: "5 Elm St", location: { latitude: 40.75, longitude: -73.98 },
      rating: 4.6, userRatingCount: 88, priceLevel: "PRICE_LEVEL_MODERATE", priceRange: { startPrice: { currencyCode: "USD", units: "10" }, endPrice: { currencyCode: "USD", units: "20" } },
      currentOpeningHours: { openNow: true, weekdayDescriptions: ["Monday: 11:00 AM – 10:00 PM"] }, websiteUri: "https://realgrill.example", types: ["greek_restaurant"],
      primaryTypeDisplayName: { text: "Greek Restaurant" }, servesVegetarianFood: true,
    }, origin, { legs: [{ duration: "540s", distanceMeters: 1200 }] }, "walk")!;
    expect(p).toMatchObject({ name: "Real Grill", price_level: 2, price_range: "$10–20", open_now: true, travel: { minutes: 9, distance_m: 1200, source: "google" } });
    expect(p.hours).toEqual(["Monday: 11:00 AM – 10:00 PM"]);
  });

  it("leaves unknown fields empty instead of guessing", () => {
    const p = normalizeGooglePlace({ id: "x", displayName: { text: "Corner Shop" }, location: { latitude: 40.75, longitude: -73.98 }, websiteUri: "javascript:alert(1)" }, origin, undefined, "drive")!;
    expect(p).toMatchObject({ rating: null, price_level: null, price_range: null, open_now: null, hours: null, website: null });
    expect(p.travel?.source).toBe("estimate");
    expect(normalizeGooglePlace({ id: "y", location: { latitude: 1, longitude: 1 } }, origin, undefined, "drive")).toBeNull();
  });
});

describe("what to order", () => {
  it("maps the kind of place to typical dishes", () => {
    expect(typicalMealIds(place())[0]).toBe("souvlaki-plate");
    expect(typicalMealIds(place({ types: ["supermarket"], type_label: "Supermarket" }))).toContain("rotisserie-salad");
    expect(typicalMealIds(place({ types: ["deli"], type_label: "Deli", name: "Joe's" }))).toContain("turkey-sandwich");
  });

  it("labels typical dishes as not confirmed and never gives them a price", () => {
    const recs = typicalRecommendations(place(), input, 3);
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(r.basis).toBe("typical");
      expect(r.price).toBeNull();
      expect(r.source_label).toMatch(/not confirmed on this menu/);
      expect(r.nutrition_source).toBe("usda");
      expect(Math.abs(r.totals.kcal - 600)).toBeLessThan(250);
    }
  });

  it("respects allergies, exclusions and calorie/protein filters", () => {
    const recs = typicalRecommendations(place({ types: ["deli"], type_label: "Deli" }), { ...input, prefs: { ...prefs, allergens: ["wheat", "dairy"] } }, 5);
    for (const r of recs) expect(checkMeal({ name: r.item_name, lines: r.lines }, { allergens: ["wheat", "dairy"], excluded_ingredients: ["Turkey breast"] }).ok).toBe(true);
    const filtered = typicalRecommendations(place(), { ...input, max_kcal: 500, min_protein_g: 30 }, 5);
    for (const r of filtered) {
      expect(r.totals.kcal).toBeLessThanOrEqual(500);
      expect(r.totals.protein_g).toBeGreaterThanOrEqual(30);
    }
  });

  const item = (over: Partial<MenuItem>): MenuItem => ({ name: "Item", description: null, price_text: null, kcal: 600, protein_g: 40, carbs_g: null, fat_g: null, published: false, confidence: "low", source_url: null, assumption: null, ...over });

  it("ranks real menu items, puts published nutrition first and skips items without numbers", () => {
    const { recs, skipped } = menuRecommendations(place(), [
      item({ name: "Chicken souvlaki plate", price_text: "$15.95", kcal: 640, protein_g: 45 }),
      item({ name: "Grilled salmon", kcal: 700, protein_g: 42, published: true, confidence: "high", source_url: "https://taverna.example/nutrition" }),
      item({ name: "Mystery special", kcal: null, protein_g: null }),
      item({ name: "Peanut noodle bowl", kcal: 620, protein_g: 25 }),
    ], { ...input, prefs: { ...prefs, allergens: ["peanuts"] } });
    expect(recs[0]).toMatchObject({ item_name: "Grilled salmon", basis: "menu_published", nutrition_source: "restaurant", source_url: "https://taverna.example/nutrition" });
    expect(recs.find((r) => r.item_name === "Chicken souvlaki plate")).toMatchObject({ basis: "menu_estimate", price: "$15.95" });
    expect(recs.some((r) => /peanut/i.test(r.item_name))).toBe(false);
    expect(skipped).toEqual(["Mystery special"]);
  });

  it("parses pasted menu text with prices and skips headings", () => {
    expect(parseMenuText("STARTERS\nHummus plate – with pita $8.50\n• Chicken souvlaki plate: rice, salad, tzatziki 15.95\nGreek salad\n\n$$$")).toEqual([
      { name: "Hummus plate", description: "with pita", price_text: "$8.50" },
      { name: "Chicken souvlaki plate", description: "rice, salad, tzatziki", price_text: "$15.95" },
      { name: "Greek salad", description: null, price_text: null },
    ]);
  });

  it("suggests ordering changes from the dish itself", () => {
    expect(orderTips("Burger with fries", [])).toContain("Swap fries for a side salad or vegetables.");
    expect(orderTips("Greek salad", [{ name: "Feta", kcal: 100 }])).toEqual(expect.arrayContaining(["Ask for dressing on the side.", "Light on the cheese."]));
    expect(orderTips("Rotisserie chicken", [], true)[0]).toMatch(/nutrition label/);
  });
});

describe("AI menu lookup", () => {
  // Fake Claude client: web search returned one listing site; the model's text cited nothing else.
  const fakeClient = (items: unknown[], citations: string[]) => ({
    beta: {
      messages: {
        parse: async () => ({
          stop_reason: "end_turn",
          parsed_output: { found_menu: true, items },
          content: [
            { type: "web_search_tool_result", tool_use_id: "s1", content: citations.map((url) => ({ type: "web_search_result", url, title: "", encrypted_content: "", page_age: null })) },
            { type: "text", text: "{}", citations: [] },
          ],
        }),
      },
    },
  }) as never;
  const ai = (name: string, source_url: string | null, extra: object = {}) => ({
    name, description: null, price_text: "$14", published_kcal: null, published_protein_g: null, estimated_kcal: 650, estimated_protein_g: 40,
    estimated_carbs_g: 50, estimated_fat_g: 20, confidence: "medium", assumption: "regular portion", source_url, ...extra,
  });

  it("keeps only items whose source came from the search results or the business's own site", async () => {
    const r = await lookupMenuWithAI({ name: "Test Taverna", address: "1 Main St", website: "https://www.taverna.example" }, fakeClient([
      ai("Souvlaki plate", "https://taverna.example/menu"),
      ai("Gyro", "https://menus.example.com/test-taverna"),
      ai("Invented dish", "https://made-up.example/x"),
      ai("No source", null),
      ai("Salmon", "https://taverna.example/menu", { published_kcal: 540, published_protein_g: 46 }),
    ], ["https://menus.example.com/test-taverna"]));
    expect(r.items.map((i) => i.name)).toEqual(["Souvlaki plate", "Gyro", "Salmon"]);
    expect(r.dropped).toBe(2);
    expect(r.items[2]).toMatchObject({ published: true, kcal: 540, protein_g: 46, confidence: "high" });
    expect(r.items[0]).toMatchObject({ published: false, kcal: 650, price_text: "$14" });
  });
});
