/**
 * Integration tests against a real PostgreSQL database with the migrations applied
 * (see README → Testing). Skipped unless TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("services on PostgreSQL", () => {
  let admin: postgres.Sql;
  let alice: string;
  let bob: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let svc: any;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    admin = postgres(url!, { max: 1 });
    const stamp = Date.now();
    [{ id: alice }] = await admin`insert into auth.users (email) values (${`alice-${stamp}@example.test`}) returning id`;
    [{ id: bob }] = await admin`insert into auth.users (email) values (${`bob-${stamp}@example.test`}) returning id`;
    svc = {
      ...(await import("@/lib/services/onboarding")),
      ...(await import("@/lib/services/day")),
      ...(await import("@/lib/services/templates")),
      ...(await import("@/lib/services/account")),
      ...(await import("@/lib/nutrition/engine")),
      ...(await import("@/lib/db/client")),
      presets: (await import("@/data/presets")).PRESETS,
    };
    const preset = svc.presets[0];
    for (const id of [alice, bob]) {
      await svc.completeOnboarding(id, null, {
        profile: {
          display_name: "Test", timezone: "America/New_York", unit_system: "us", sex: null, birth_year: null, height_cm: null,
          starting_weight_kg: 95, goal_weight_kg: 82, primary_goal: "weight_loss", theme: "system",
        },
        current_weight_kg: 95,
        targets: preset.targets,
        preferences: preset.preferences,
        start_with: id === alice ? "sample" : "manual",
      });
    }
  });

  afterAll(async () => {
    await admin`delete from auth.users where id in (${alice}, ${bob})`;
    await admin.end();
    await svc.db().end();
  });

  it("materializes today from the active template with targets", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const day = await svc.getDay(alice, today);
    expect(day.is_projection).toBe(false);
    expect(day.meals).toHaveLength(4);
    expect(day.targets.calories_kcal).toBe(1750);
    expect(day.summary.consumed.kcal).toBe(0);
    expect(day.summary.remaining_kcal).toBe(1750);
  });

  it("complete → partial edit → undo keeps one active log and full history", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    let day = await svc.getDay(alice, today);
    const lunch = day.meals.find((m: { slot: string }) => m.slot === "lunch");
    day = await svc.applyToDay(alice, today, (s: unknown) => svc.completeMeal(s, lunch.id));
    expect(day.summary.consumed.kcal).toBe(lunch.planned.kcal);
    const firstLine = lunch.lines[0];
    day = await svc.applyToDay(alice, today, (s: unknown) =>
      svc.completeMeal(s, lunch.id, [{ ingredient_id: firstLine.id, quantity: firstLine.quantity / 2 }]),
    );
    const m = day.meals.find((x: { id: string }) => x.id === lunch.id);
    expect(m.status).toBe("partial");
    expect(m.log.revision).toBe(2);
    expect(day.summary.consumed.kcal).toBeCloseTo(lunch.planned.kcal - firstLine.kcal / 2, 1);
    day = await svc.applyToDay(alice, today, (s: unknown) => svc.undoMeal(s, lunch.id));
    expect(day.summary.consumed.kcal).toBe(0);
    const logs = await admin`select voided_at from consumption_logs where daily_meal_id = ${lunch.id}`;
    expect(logs).toHaveLength(1);
    expect(logs[0].voided_at).not.toBeNull();
    const audit = await admin`select action from meal_adjustments where daily_meal_id = ${lunch.id} order by created_at`;
    expect(audit.map((a) => a.action)).toEqual(["complete", "edit_log", "undo"]);
  });

  it("replacement and revert never touch the template", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    let day = await svc.getDay(alice, today);
    const dinner = day.meals.find((m: { slot: string }) => m.slot === "dinner");
    const [before] = await admin`select count(*)::int as n from meal_ingredients mi join meals m on m.id = mi.meal_id where m.id = (select source_meal_id from daily_meals where id = ${dinner.id})`;
    day = await svc.applyToDay(alice, today, (s: unknown) =>
      svc.replaceMeal(s, dinner.id, {
        name: "Grilled sea bass",
        lines: [{ name: "Sea bass", quantity: 6, unit: "oz", kcal: 210, protein_g: 40, carbs_g: 0, fat_g: 4.4, nutrition_source: "user", confidence: "medium", grocery_category: "seafood" }],
      }),
    );
    const repl = day.meals.find((m: { replaces_daily_meal_id: string }) => m.replaces_daily_meal_id === dinner.id);
    expect(repl.name).toBe("Grilled sea bass");
    expect(day.summary.planned.kcal).toBe(day.meals.filter((m: { status: string }) => m.status !== "replaced").reduce((a: number, m: { planned: { kcal: number } }) => a + m.planned.kcal, 0));
    day = await svc.applyToDay(alice, today, (s: unknown) => svc.completeMeal(s, repl.id));
    day = await svc.applyToDay(alice, today, (s: unknown) => svc.revertReplacement(s, repl.id));
    expect(day.meals.find((m: { id: string }) => m.id === dinner.id).status).toBe("planned");
    expect(day.summary.consumed.kcal).toBe(0);
    const [after] = await admin`select count(*)::int as n from meal_ingredients mi join meals m on m.id = mi.meal_id where m.id = (select source_meal_id from daily_meals where id = ${dinner.id})`;
    expect(after.n).toBe(before.n);
  });

  it("row-level security isolates users", async () => {
    const aliceDays = await svc.withUser(alice, (tx: postgres.Sql) => tx`select count(*)::int as n from daily_meal_plans`);
    const bobSeesTemplates = await svc.withUser(bob, (tx: postgres.Sql) => tx`select count(*)::int as n from meal_plan_templates`);
    const bobSeesAliceMeals = await svc.withUser(bob, (tx: postgres.Sql) => tx`select count(*)::int as n from daily_meals where user_id = ${alice}`);
    expect(aliceDays[0].n).toBeGreaterThan(0);
    expect(bobSeesTemplates[0].n).toBe(0);
    expect(bobSeesAliceMeals[0].n).toBe(0);
    await expect(
      svc.withUser(bob, (tx: postgres.Sql) => tx`insert into favorite_meals (user_id, name, ingredients, kcal, protein_g) values (${alice}, 'x', '[]', 1, 1)`),
    ).rejects.toThrow(/row-level security/);
  });

  it("future days are projected and moving a meal materializes both days", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const { addDays } = await import("@/lib/dates");
    const tomorrow = addDays(today, 1);
    const proj = await svc.getDay(alice, tomorrow);
    expect(proj.is_projection).toBe(true);
    const todayDay = await svc.getDay(alice, today);
    const snack = todayDay.meals.find((m: { slot: string; status: string }) => m.slot === "snack" && m.status === "planned");
    const r = await svc.moveMeal(alice, today, snack.id, tomorrow);
    expect(r.to.is_projection).toBe(false);
    expect(r.to.meals.filter((m: { slot: string }) => m.slot === "snack")).toHaveLength(2);
    expect(r.from.meals.some((m: { id: string }) => m.id === snack.id)).toBe(false);
  });

  it("exports only the user's own data", async () => {
    const data = await svc.exportUserData(bob);
    expect(data.meal_plan_templates).toHaveLength(0);
    expect(data.profile.id).toBe(bob);
    expect(data.nutrition_targets).toHaveLength(1);
  });
});
