import { describe, expect, it } from "vitest";
import { brandName, brandOwner, firstName, possessive } from "@/lib/brand";

describe("brandName", () => {
  it("uses the first name", () => {
    expect(brandName("Bob")).toBe("Bob’s Meal Compass");
    expect(brandName("  bob smith ")).toBe("Bob’s Meal Compass");
  });
  it("uses a bare apostrophe after a final s", () => {
    expect(possessive("James")).toBe("James’");
    expect(brandName("Chris Evans")).toBe("Chris’ Meal Compass");
  });
  it("falls back when no name is set", () => {
    expect(brandName(null)).toBe("MyMeal Compass");
    expect(brandName("   ")).toBe("MyMeal Compass");
    expect(brandName("!!!")).toBe("MyMeal Compass");
  });
  it("ignores the email placeholder name", () => {
    expect(brandName("bcoolguy", "bcoolguy@example.com")).toBe("MyMeal Compass");
    expect(brandName("Bob", "bcoolguy@example.com")).toBe("Bob’s Meal Compass");
  });
  it("keeps accents, hyphens and apostrophes", () => {
    expect(firstName("José")).toBe("José");
    expect(firstName("Anne-Marie")).toBe("Anne-Marie");
    expect(firstName("D'Andre")).toBe("D'Andre");
  });
});

describe("brandOwner", () => {
  it("returns the possessive first name or null", () => {
    expect(brandOwner("Alexandria Smith")).toBe("Alexandria’s");
    expect(brandOwner(null)).toBeNull();
  });
});
