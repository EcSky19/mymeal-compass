import type { GroceryCategory, IngredientLine } from "./types";
import { convert, formatQuantity, normalizeUnit, unitDimension } from "./units";

export const GROCERY_LABEL: Record<GroceryCategory, string> = {
  meat_poultry: "Meat and poultry", seafood: "Seafood", dairy: "Dairy and eggs", fruits: "Fruits", vegetables: "Vegetables",
  grains_bread: "Grains, bread and potatoes", nuts: "Nuts", oils_seasonings: "Oils and seasonings", other: "Other groceries",
};
const ORDER: GroceryCategory[] = ["meat_poultry", "seafood", "dairy", "vegetables", "fruits", "grains_bread", "nuts", "oils_seasonings", "other"];

export interface GroceryItem { key: string; name: string; quantity: number; unit: string; us: string; metric: string | null }

/**
 * Combines identical ingredients (same name, compatible unit) across meals and
 * reports totals in US and metric units.
 */
export function buildGroceryList(lines: Pick<IngredientLine, "name" | "quantity" | "unit" | "grocery_category">[], people = 1) {
  const groups = new Map<string, { name: string; cat: GroceryCategory; dim: string; base: number; unit: string }>();
  for (const l of lines) {
    const unit = normalizeUnit(l.unit);
    const dim = unitDimension(unit);
    const baseUnit = dim === "mass" ? "g" : dim === "volume" ? "ml" : unit;
    const key = `${l.name.trim().toLowerCase()}|${dim}|${dim === "count" ? unit : ""}`;
    const qty = (dim === "count" ? l.quantity : convert(l.quantity, unit, baseUnit)) * people;
    const g = groups.get(key);
    if (g) g.base += qty;
    else groups.set(key, { name: l.name.trim(), cat: l.grocery_category ?? "other", dim, base: qty, unit: baseUnit });
  }
  const items = [...groups.entries()].map(([key, g]) => {
    let us: string, metric: string | null = null;
    if (g.dim === "mass") {
      const oz = convert(g.base, "g", "oz");
      us = oz >= 16 ? `${formatQuantity(Math.round((oz / 16) * 100) / 100)} lb` : `${formatQuantity(Math.round(oz * 4) / 4)} oz`;
      metric = g.base >= 1000 ? `${Math.round(g.base / 100) / 10} kg` : `${Math.round(g.base)} g`;
    } else if (g.dim === "volume") {
      const cups = convert(g.base, "ml", "cup");
      us = cups >= 0.25 ? `${formatQuantity(Math.round(cups * 4) / 4)} cup` : `${formatQuantity(Math.round(convert(g.base, "ml", "tsp") * 2) / 2)} tsp`;
      metric = `${Math.round(g.base)} ml`;
    } else {
      us = `${formatQuantity(Math.round(g.base * 100) / 100)} ${g.unit}`;
    }
    return { cat: g.cat, item: { key, name: g.name, quantity: g.base, unit: g.unit, us, metric } as GroceryItem };
  });
  return ORDER.map((category) => ({
    category,
    items: items.filter((i) => i.cat === category).map((i) => i.item).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.items.length);
}
