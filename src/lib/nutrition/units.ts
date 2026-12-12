/**
 * Unit parsing and conversion. Mass and volume units convert within their own
 * dimension; count units ("large", "slice", "olive") only scale against themselves.
 */

type Dimension = "mass" | "volume" | "count";

interface UnitDef {
  dim: Dimension;
  /** grams for mass, millilitres for volume, 1 for count. */
  factor: number;
  label: string;
}

const UNITS: Record<string, UnitDef> = {
  g: { dim: "mass", factor: 1, label: "g" },
  kg: { dim: "mass", factor: 1000, label: "kg" },
  mg: { dim: "mass", factor: 0.001, label: "mg" },
  oz: { dim: "mass", factor: 28.349523125, label: "oz" },
  lb: { dim: "mass", factor: 453.59237, label: "lb" },
  ml: { dim: "volume", factor: 1, label: "ml" },
  l: { dim: "volume", factor: 1000, label: "l" },
  tsp: { dim: "volume", factor: 4.92892159375, label: "tsp" },
  tbsp: { dim: "volume", factor: 14.78676478125, label: "tbsp" },
  cup: { dim: "volume", factor: 236.5882365, label: "cup" },
  "fl oz": { dim: "volume", factor: 29.5735295625, label: "fl oz" },
};

const ALIASES: Record<string, string> = {
  gram: "g", grams: "g", gr: "g",
  kilogram: "kg", kilograms: "kg", kgs: "kg",
  milligram: "mg", milligrams: "mg",
  ounce: "oz", ounces: "oz",
  pound: "lb", pounds: "lb", lbs: "lb",
  milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml", mls: "ml",
  liter: "l", liters: "l", litre: "l", litres: "l",
  teaspoon: "tsp", teaspoons: "tsp", tsps: "tsp",
  tablespoon: "tbsp", tablespoons: "tbsp", tbsps: "tbsp", tbs: "tbsp",
  cups: "cup", c: "cup",
  "fluid ounce": "fl oz", "fluid ounces": "fl oz", floz: "fl oz",
};

export function normalizeUnit(unit: string): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, "");
  if (UNITS[u]) return u;
  if (ALIASES[u]) return ALIASES[u];
  // count units: singularize simple plurals ("slices" → "slice", "pieces" → "piece")
  if (u.endsWith("ies")) return u.slice(0, -3) + "y";
  if (u.endsWith("es") && /(ch|sh|ss|x)es$/.test(u)) return u.slice(0, -2);
  if (u.endsWith("s") && u.length > 3) return u.slice(0, -1);
  return u;
}

export function unitDimension(unit: string): Dimension {
  return UNITS[normalizeUnit(unit)]?.dim ?? "count";
}

export function canConvert(from: string, to: string): boolean {
  const a = normalizeUnit(from);
  const b = normalizeUnit(to);
  if (a === b) return true;
  const da = UNITS[a];
  const db = UNITS[b];
  return !!da && !!db && da.dim === db.dim;
}

/** Converts a quantity between compatible units. Throws on incompatible units. */
export function convert(quantity: number, from: string, to: string): number {
  const a = normalizeUnit(from);
  const b = normalizeUnit(to);
  if (a === b) return quantity;
  const da = UNITS[a];
  const db = UNITS[b];
  if (!da || !db || da.dim !== db.dim) {
    throw new Error(`Cannot convert ${from} to ${to}`);
  }
  return (quantity * da.factor) / db.factor;
}

/** Units the user may pick when editing a portion of a line measured in `unit`. */
export function compatibleUnits(unit: string): string[] {
  const n = normalizeUnit(unit);
  const def = UNITS[n];
  if (!def) return [n];
  return Object.keys(UNITS).filter((k) => UNITS[k].dim === def.dim && k !== "mg");
}

const FRACTIONS: Record<string, number> = {
  "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75,
  "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6,
  "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
};

function parseNumberToken(token: string): number | null {
  const t = token.trim();
  if (!t) return null;
  if (FRACTIONS[t] !== undefined) return FRACTIONS[t];
  // "1½"
  const mixedGlyph = t.match(/^(\d+)([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])$/);
  if (mixedGlyph) return Number(mixedGlyph[1]) + FRACTIONS[mixedGlyph[2]];
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
  if (/^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t)) return Number(t);
  return null;
}

export interface ParsedPortion {
  quantity: number;
  unit: string;
  /** The text as written, kept for display. */
  text: string;
  /** True when the source gave a range ("5–6 olives") and we used the midpoint. */
  approximate: boolean;
}

/**
 * Parses portions such as "3 ½ oz", "1 ¼ cup", "2 slices", "5–6 olives",
 * "250 g", "1 medium", "1 portion", "1/2 cup".
 */
export function parsePortion(input: string): ParsedPortion | null {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text) return null;

  // Range: "5–6 olives" / "5-6 olives"
  const range = text.match(/^(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*(.*)$/);
  if (range) {
    const q = (Number(range[1]) + Number(range[2])) / 2;
    return { quantity: q, unit: normalizeUnit(range[3] || "serving"), text, approximate: true };
  }

  const tokens = text.split(" ");
  let quantity = 0;
  let consumed = 0;
  for (const tok of tokens) {
    const n = parseNumberToken(tok);
    if (n === null) break;
    quantity += n;
    consumed++;
  }
  if (consumed === 0) {
    // "½cup" without space
    const m = text.match(/^([\d.\/½⅓⅔¼¾⅛⅜⅝⅞]+)(.*)$/);
    if (m) {
      const n = parseNumberToken(m[1]);
      if (n !== null) return { quantity: n, unit: normalizeUnit(m[2] || "serving"), text, approximate: false };
    }
    return null;
  }
  const unitText = tokens.slice(consumed).join(" ") || "serving";
  if (quantity <= 0) return null;
  return { quantity, unit: normalizeUnit(unitText), text, approximate: false };
}

/** Pretty quantity for display: 3.5 → "3 ½", 0.75 → "¾". */
export function formatQuantity(q: number): string {
  const whole = Math.floor(q + 1e-9);
  const rest = q - whole;
  const glyphs: [number, string][] = [
    [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"],
  ];
  for (const [v, g] of glyphs) {
    if (Math.abs(rest - v) < 0.01) return whole ? `${whole} ${g}` : g;
  }
  if (rest < 0.01) return String(whole);
  return String(Math.round(q * 100) / 100);
}

export function formatPortion(quantity: number, unit: string): string {
  return `${formatQuantity(quantity)} ${unit}`;
}

const G_PER_OZ = UNITS.oz.factor;
export const kgToLb = (kg: number) => kg / (UNITS.lb.factor / 1000);
export const lbToKg = (lb: number) => lb * (UNITS.lb.factor / 1000);
export const gToOz = (g: number) => g / G_PER_OZ;
