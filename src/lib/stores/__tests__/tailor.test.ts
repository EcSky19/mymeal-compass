import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../../nutrition/grocery";
import { costcoPack, sectionFor, STORES, storeSearchUrl } from "../profiles";
import { listFingerprint, tailorList } from "../tailor";

const list = buildGroceryList([
  { name: "Chicken breast", quantity: 600, unit: "g", grocery_category: "meat_poultry" },
  { name: "Sweet potato", quantity: 400, unit: "g", grocery_category: "grains_bread" },
  { name: "Whole wheat tortillas", quantity: 4, unit: "piece", grocery_category: "grains_bread" },
  { name: "Large eggs", quantity: 10, unit: "large", grocery_category: "dairy" },
  { name: "Frozen mixed berries", quantity: 1, unit: "cup", grocery_category: "fruits" },
  { name: "Quinoa", quantity: 200, unit: "g", grocery_category: "grains_bread" },
]);

describe("store-specific lists", () => {
  it("puts items in the store's sections, in walking order", () => {
    const t = tailorList("trader_joes", list);
    expect(t.sections.map((s) => s.id)).toEqual(["produce", "bakery", "dairy", "meat", "pantry", "frozen"]);
    expect(t.sections[0].label).toBe("Fresh produce and flowers");
    expect(t.sections.find((s) => s.id === "produce")!.items[0].name).toBe("Sweet potato");
  });

  it("only gives bulk pack sizes at Costco", () => {
    const costco = tailorList("costco", list).sections.flatMap((s) => s.items);
    const chicken = costco.find((i) => i.name === "Chicken breast")!;
    expect(chicken.pack).toMatch(/6 lb/);
    expect(chicken.packs).toBe(1);
    expect(costco.find((i) => i.name === "Large eggs")!.packs).toBe(1);
    for (const store of ["trader_joes", "whole_foods"] as const) {
      expect(tailorList(store, list).sections.flatMap((s) => s.items).every((i) => i.pack === null)).toBe(true);
    }
  });

  it("works out how many bulk packs cover the week", () => {
    expect(costcoPack("Chicken breast", { quantity: 3000, unit: "g" })).toEqual({ pack: "about 6 lb tray", packs: 2 });
    expect(costcoPack("Dragon fruit", { quantity: 1, unit: "piece" })).toBeNull();
    expect(costcoPack("Cucumber, tomato, onion", { quantity: 500, unit: "ml" })).toBeNull();
    expect(costcoPack("Greek yogurt dressing", { quantity: 30, unit: "ml" })).toBeNull();
    expect(costcoPack("Wholegrain bread", { quantity: 12, unit: "slice" })).toEqual({ pack: "2 loaves", packs: null });
  });

  it("applies AI matches and searches for the swap when an item isn't carried", () => {
    const quinoa = list.flatMap((g) => g.items).find((i) => i.name === "Quinoa")!;
    const t = tailorList("trader_joes", list, [{ key: quinoa.key, section: "frozen", product: "Trader Joe's Organic Tricolor Quinoa", availability: "unlikely", swap: "Organic Quinoa Duo" }]);
    const item = t.sections.find((s) => s.id === "frozen")!.items.find((i) => i.name === "Quinoa")!;
    expect(item.product).toBe("Trader Joe's Organic Tricolor Quinoa");
    expect(item.searchUrl).toBe(storeSearchUrl("trader_joes", "Organic Quinoa Duo"));
  });

  it("guesses sections from names", () => {
    expect(sectionFor("Sourdough bread", "grains_bread")).toBe("bakery");
    expect(sectionFor("Egg whites", "other")).toBe("dairy");
    expect(sectionFor("Brown rice", "grains_bread")).toBe("pantry");
  });

  it("has a search link for every chain and a stable fingerprint", () => {
    for (const s of Object.values(STORES)) expect(storeSearchUrl(s.id, "greek yogurt")).toMatch(/^https:\/\/.*greek%20yogurt/);
    const items = list.flatMap((g) => g.items);
    expect(listFingerprint("costco", items)).toBe(listFingerprint("costco", [...items].reverse()));
    expect(listFingerprint("costco", items)).not.toBe(listFingerprint("whole_foods", items));
  });
});
