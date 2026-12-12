import { describe, expect, it } from "vitest";
import {
  activeLog, completeMeal, editPlannedMeal, EngineError, scalePlannedMeal, logUnplanned, replaceMeal, rescheduleMeal, revertReplacement, skipMeal, undoMeal, voidLog,
  type DayMeal, type DayState,
} from "../engine";
import type { IngredientLine } from "../types";

let n = 0;
const id = () => `id-${++n}`;

const line = (lid: string, over: Partial<IngredientLine>): IngredientLine => ({
  id: lid, name: lid, quantity: 1, unit: "serving", kcal: 0, protein_g: 0, carbs_g: null, fat_g: null,
  nutrition_source: "imported", confidence: "high", ...over,
});

const meal = (mid: string, over: Partial<DayMeal>): DayMeal => ({
  id: mid, slot: "lunch", position: 0, name: mid, scheduled_time: "12:30", status: "planned",
  origin: "template", replaces_daily_meal_id: null, lines: [], ...over,
});

function day(): DayState {
  return {
    meals: [
      meal("breakfast", { slot: "breakfast", lines: [line("yogurt", { quantity: 1, unit: "cup", kcal: 170, protein_g: 23 }), line("feta", { quantity: 1, unit: "oz", kcal: 75, protein_g: 4 })] }),
      meal("lunch", { lines: [line("chicken", { quantity: 5, unit: "oz", kcal: 235, protein_g: 44 }), line("rice", { quantity: 1, unit: "cup", kcal: 205, protein_g: 4.3 })] }),
    ],
    logs: [],
  };
}

describe("meal completion", () => {
  it("logs the full planned meal", () => {
    const r = completeMeal(day(), "lunch", [], id);
    expect(r.changes.logs).toHaveLength(1);
    expect(r.changes.logs[0]).toMatchObject({ kcal: 440, protein_g: 48.3, revision: 1, voided: false, daily_meal_id: "lunch" });
    expect(r.state.meals.find((m) => m.id === "lunch")!.status).toBe("completed");
    expect(r.changes.audit[0].action).toBe("complete");
  });

  it("recalculates when only 3 of 5 oz chicken were eaten", () => {
    const r = completeMeal(day(), "lunch", [{ ingredient_id: "chicken", quantity: 3 }], id);
    expect(r.changes.logs[0].kcal).toBeCloseTo(141 + 205, 1);
    expect(r.changes.logs[0].protein_g).toBeCloseTo(26.4 + 4.3, 1);
    expect(r.state.meals[1].status).toBe("partial");
  });

  it("marks a larger portion as modified", () => {
    const r = completeMeal(day(), "lunch", [{ ingredient_id: "rice", quantity: 1.5 }], id);
    expect(r.state.meals[1].status).toBe("modified");
  });

  it("deselecting an ingredient counts as partial", () => {
    const r = completeMeal(day(), "breakfast", [{ ingredient_id: "feta", quantity: 0 }], id);
    expect(r.changes.logs[0].kcal).toBe(170);
    expect(r.state.meals[0].status).toBe("partial");
  });

  it("refuses a log where nothing was eaten", () => {
    expect(() => completeMeal(day(), "breakfast", [{ ingredient_id: "feta", quantity: 0 }, { ingredient_id: "yogurt", quantity: 0 }], id)).toThrow(EngineError);
  });

  it("editing a completed meal updates the same log instead of duplicating it", () => {
    const first = completeMeal(day(), "lunch", [], id);
    const second = completeMeal(first.state, "lunch", [{ ingredient_id: "chicken", quantity: 3 }], id);
    const logs = second.state.logs.filter((l) => l.daily_meal_id === "lunch" && !l.voided);
    expect(logs).toHaveLength(1);
    expect(logs[0].id).toBe(first.changes.logs[0].id);
    expect(logs[0].revision).toBe(2);
    expect(second.changes.audit[0].action).toBe("edit_log");
  });
});

describe("undo", () => {
  it("voids the log and returns the meal to planned", () => {
    const done = completeMeal(day(), "lunch", [], id);
    const undone = undoMeal(done.state, "lunch");
    expect(activeLog(undone.state, "lunch")).toBeUndefined();
    expect(undone.state.logs[0].voided).toBe(true); // kept for history, not deleted
    expect(undone.state.meals[1].status).toBe("planned");
  });

  it("can complete again after undo without duplicates", () => {
    const s1 = completeMeal(day(), "lunch", [], id).state;
    const s2 = undoMeal(s1, "lunch").state;
    const s3 = completeMeal(s2, "lunch", [], id).state;
    expect(s3.logs.filter((l) => !l.voided)).toHaveLength(1);
    expect(s3.logs).toHaveLength(2);
  });

  it("un-skips a skipped meal", () => {
    const s = skipMeal(day(), "lunch").state;
    expect(s.meals[1].status).toBe("skipped");
    expect(undoMeal(s, "lunch").state.meals[1].status).toBe("planned");
  });

  it("errors when there is nothing to undo", () => {
    expect(() => undoMeal(day(), "lunch")).toThrow(EngineError);
  });
});

describe("skip and reschedule", () => {
  it("will not skip a meal that is logged", () => {
    const s = completeMeal(day(), "lunch", [], id).state;
    expect(() => skipMeal(s, "lunch")).toThrow(/Undo/);
  });
  it("reschedules and validates the time", () => {
    expect(rescheduleMeal(day(), "lunch", "13:15").state.meals[1].scheduled_time).toBe("13:15");
    expect(() => rescheduleMeal(day(), "lunch", "25:00")).toThrow();
  });
});

describe("replacement meals", () => {
  const replacement = {
    name: "Steak & potatoes",
    lines: [{ name: "Lean sirloin", quantity: 4, unit: "oz", kcal: 228, protein_g: 32, carbs_g: 0, fat_g: 10.5, nutrition_source: "usda" as const, confidence: "high" as const }],
  };

  it("keeps the original as replaced and adds the replacement in the same slot", () => {
    const r = replaceMeal(day(), "lunch", replacement, id);
    const original = r.state.meals.find((m) => m.id === "lunch")!;
    const repl = r.state.meals.find((m) => m.replaces_daily_meal_id === "lunch")!;
    expect(original.status).toBe("replaced");
    expect(repl).toMatchObject({ slot: "lunch", scheduled_time: "12:30", origin: "replacement", status: "planned" });
    expect(original.lines).toHaveLength(2); // original snapshot untouched
  });

  it("logs the replacement, not the replaced original", () => {
    const r = replaceMeal(day(), "lunch", replacement, id);
    const repl = r.state.meals.find((m) => m.replaces_daily_meal_id === "lunch")!;
    expect(() => completeMeal(r.state, "lunch", [], id)).toThrow(/replaced/);
    const done = completeMeal(r.state, repl.id, [], id);
    expect(done.changes.logs[0].kcal).toBe(228);
  });

  it("refuses to replace a meal already logged", () => {
    const s = completeMeal(day(), "lunch", [], id).state;
    expect(() => replaceMeal(s, "lunch", replacement, id)).toThrow(/Undo/);
  });

  it("reverting restores the original and voids the replacement's log", () => {
    const r = replaceMeal(day(), "lunch", replacement, id);
    const repl = r.state.meals.find((m) => m.replaces_daily_meal_id === "lunch")!;
    const done = completeMeal(r.state, repl.id, [], id);
    const reverted = revertReplacement(done.state, repl.id);
    expect(reverted.state.meals.find((m) => m.id === "lunch")!.status).toBe("planned");
    expect(reverted.state.meals.some((m) => m.id === repl.id)).toBe(false);
    expect(reverted.state.logs.every((l) => l.voided)).toBe(true);
    expect(reverted.changes.removedMealIds).toEqual([repl.id]);
  });
});

describe("unplanned meals", () => {
  const pizza = { description: "Two slices pepperoni pizza and a small Coke", kcal: 850, protein_g: 30, carbs_g: null, fat_g: null, nutrition_source: "user" as const, confidence: "medium" as const };

  it("adds an unplanned meal in addition to the plan", () => {
    const r = logUnplanned(day(), pizza, id);
    expect(r.state.logs).toHaveLength(1);
    expect(r.state.logs[0]).toMatchObject({ daily_meal_id: null, is_unplanned: true, kcal: 850 });
    expect(r.state.meals.every((m) => m.status === "planned")).toBe(true);
  });

  it("logs an unplanned meal instead of a planned one", () => {
    const r = logUnplanned(day(), { ...pizza, replaces_meal_id: "lunch" }, id);
    expect(r.state.meals.find((m) => m.id === "lunch")!.status).toBe("replaced");
    const added = r.state.meals.find((m) => m.replaces_daily_meal_id === "lunch")!;
    expect(added.origin).toBe("unplanned");
    expect(activeLog(r.state, added.id)).toMatchObject({ kcal: 850, is_unplanned: true });
  });

  it("voids an unplanned addition", () => {
    const r = logUnplanned(day(), pizza, id);
    const v = voidLog(r.state, r.state.logs[0].id);
    expect(v.state.logs[0].voided).toBe(true);
  });
});

describe("editing the day's plan", () => {
  it("scales a planned meal without touching other meals", () => {
    const r = scalePlannedMeal(day(), "lunch", 0.5);
    const lunch = r.state.meals.find((m) => m.id === "lunch")!;
    expect(lunch.lines.map((l) => l.kcal)).toEqual([117.5, 102.5]);
    expect(lunch.lines[0].quantity).toBe(2.5);
    expect(r.state.meals[0].lines[0].kcal).toBe(170);
  });
  it("replaces an individual ingredient", () => {
    const s = day();
    const lines = s.meals[1].lines.map((l) => (l.id === "rice" ? { ...l, name: "Bulgur", kcal: 151, protein_g: 5.6 } : l));
    const r = editPlannedMeal(s, "lunch", { lines });
    expect(r.state.meals[1].lines[1]).toMatchObject({ name: "Bulgur", kcal: 151 });
    expect(r.changes.audit[0].action).toBe("edit_plan");
  });
  it("refuses to edit a logged meal", () => {
    const s = completeMeal(day(), "lunch", [], id).state;
    expect(() => scalePlannedMeal(s, "lunch", 2)).toThrow(EngineError);
  });
});
