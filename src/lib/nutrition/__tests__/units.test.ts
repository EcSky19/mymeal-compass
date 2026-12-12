import { describe, expect, it } from "vitest";
import { canConvert, convert, formatQuantity, normalizeUnit, parsePortion } from "../units";

describe("parsePortion", () => {
  it.each([
    ["3 ½ oz", 3.5, "oz", false],
    ["1 ¼ cup", 1.25, "cup", false],
    ["½ cup", 0.5, "cup", false],
    ["2 slices", 2, "slice", false],
    ["250 g", 250, "g", false],
    ["1 medium", 1, "medium", false],
    ["1/2 cup", 0.5, "cup", false],
    ["5–6 olives", 5.5, "olive", true],
    ["2 ½ tsp", 2.5, "tsp", false],
    ["3 tablespoons", 3, "tbsp", false],
  ])("parses %s", (text, q, unit, approx) => {
    const p = parsePortion(text)!;
    expect(p.quantity).toBeCloseTo(q);
    expect(p.unit).toBe(unit);
    expect(p.approximate).toBe(approx);
    expect(p.text).toBe(text);
  });

  it("rejects text without a quantity", () => {
    expect(parsePortion("some chicken")).toBeNull();
    expect(parsePortion("")).toBeNull();
  });
});

describe("convert", () => {
  it("converts mass", () => {
    expect(convert(1, "oz", "g")).toBeCloseTo(28.3495, 3);
    expect(convert(100, "g", "oz")).toBeCloseTo(3.5274, 3);
    expect(convert(1, "lb", "oz")).toBeCloseTo(16, 6);
  });
  it("converts volume", () => {
    expect(convert(1, "tbsp", "tsp")).toBeCloseTo(3, 6);
    expect(convert(1, "cup", "tbsp")).toBeCloseTo(16, 6);
  });
  it("refuses cross-dimension conversion", () => {
    expect(canConvert("cup", "g")).toBe(false);
    expect(() => convert(1, "cup", "g")).toThrow();
    expect(() => convert(1, "slice", "g")).toThrow();
  });
  it("normalizes aliases and plurals", () => {
    expect(normalizeUnit("Ounces")).toBe("oz");
    expect(normalizeUnit("slices")).toBe("slice");
    expect(normalizeUnit("pieces")).toBe("piece");
  });
});

describe("formatQuantity", () => {
  it("uses fraction glyphs", () => {
    expect(formatQuantity(3.5)).toBe("3 ½");
    expect(formatQuantity(0.75)).toBe("¾");
    expect(formatQuantity(2)).toBe("2");
    expect(formatQuantity(1.4)).toBe("1.4");
  });
});
