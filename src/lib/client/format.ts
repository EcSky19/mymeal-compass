import { convert, formatQuantity, normalizeUnit, unitDimension } from "@/lib/nutrition/units";

export const kgToDisplay = (kg: number | null | undefined, system: "us" | "metric") =>
  kg == null ? null : system === "us" ? Math.round(kg * 2.20462262 * 10) / 10 : Math.round(kg * 10) / 10;
export const displayToKg = (v: number, system: "us" | "metric") => (system === "us" ? v / 2.20462262 : v);
export const weightUnit = (system: "us" | "metric") => (system === "us" ? "lb" : "kg");

/** "3 ½ oz" with a metric hint ("≈ 99 g") for mass/volume units. */
export function portion(q: number, unit: string, text?: string | null) {
  const main = text || `${formatQuantity(q)} ${unit}`;
  const u = normalizeUnit(unit);
  const dim = unitDimension(u);
  let alt: string | null = null;
  if (dim === "mass" && u !== "g") alt = `≈ ${Math.round(convert(q, u, "g"))} g`;
  else if (dim === "mass" && u === "g") alt = `≈ ${formatQuantity(Math.round(convert(q, "g", "oz") * 4) / 4)} oz`;
  else if (dim === "volume" && u !== "ml") alt = `≈ ${Math.round(convert(q, u, "ml"))} ml`;
  return { main, alt };
}

export const SLOT_LABEL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner", extra: "Extra" };

export const STATUS_LABEL: Record<string, string> = {
  planned: "Planned", completed: "Eaten", partial: "Partly eaten", modified: "Modified", replaced: "Replaced", skipped: "Skipped",
};

export const SOURCE_LABEL: Record<string, string> = {
  imported: "From your plan", usda: "USDA", open_food_facts: "Open Food Facts", restaurant: "Restaurant", user: "Entered by you",
  ai_estimate: "AI estimate", calculated: "Calculated",
};
