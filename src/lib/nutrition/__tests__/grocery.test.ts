import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../grocery";

describe("grocery list", () => {
  it("combines identical ingredients across meals and units", () => {
    const list = buildGroceryList([
      { name: "Grilled chicken breast", quantity: 3.5, unit: "oz", grocery_category: "meat_poultry" },
      { name: "Grilled chicken breast", quantity: 100, unit: "g", grocery_category: "meat_poultry" },
      { name: "Plain 2% Greek yogurt", quantity: 1, unit: "cup", grocery_category: "dairy" },
      { name: "Plain 2% Greek yogurt", quantity: 0.5, unit: "cup", grocery_category: "dairy" },
      { name: "Kiwi", quantity: 1, unit: "medium", grocery_category: "fruits" },
      { name: "Kiwi", quantity: 1, unit: "medium", grocery_category: "fruits" },
    ]);
    const chicken = list.find((g) => g.category === "meat_poultry")!.items[0];
    expect(chicken.quantity).toBeCloseTo(3.5 * 28.3495 + 100, 1);
    expect(chicken.metric).toBe("199 g");
    expect(chicken.us).toBe("7 oz");
    expect(list.find((g) => g.category === "dairy")!.items[0].us).toBe("1 ½ cup");
    expect(list.find((g) => g.category === "fruits")!.items[0].us).toBe("2 medium");
  });
  it("scales by the number of people", () => {
    const [g] = buildGroceryList([{ name: "Salmon", quantity: 5, unit: "oz", grocery_category: "seafood" }], 2);
    expect(g.items[0].us).toBe("10 oz");
  });
});
