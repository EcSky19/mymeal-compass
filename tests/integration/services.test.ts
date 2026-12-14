/**
 * Integration tests against a real PostgreSQL database with the migrations applied
 * (see README → Testing). Skipped unless TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
// Find Food Near Me uses labelled sample places in tests (never in production).
process.env.AUTH_MODE = "dev";
process.env.PLACES_DEMO = "1";
delete process.env.GOOGLE_MAPS_API_KEY;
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
      ...(await import("@/lib/services/actions")),
      ...(await import("@/lib/services/suggestions")),
      ...(await import("@/lib/services/assistant")),
      ...(await import("@/lib/services/nearby")),
      ...(await import("@/lib/services/progress")),
      ...(await import("@/lib/services/notifications")),
      ...(await import("@/lib/services/health-sync")),
      ...(await import("@/lib/services/grocery")),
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
        screening: {
          pregnant_or_breastfeeding: false, eating_disorder_history: false, diabetes: false, glucose_lowering_medication: false,
          kidney_disease: false, glp1_medication: false, medical_supervision: false, notes: null, accept_disclaimer: true,
        },
        acknowledged: true,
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
    expect(data.health_screening).toHaveLength(1);
  });

  it("refuses onboarding targets below the safe floor without supervision", async () => {
    const [{ id }] = await admin`insert into auth.users (email) values (${`carol-${Date.now()}@example.test`}) returning id`;
    try {
      await expect(svc.completeOnboarding(id, null, {
        profile: {
          display_name: "Carol", timezone: "America/New_York", unit_system: "us", sex: "female", birth_year: 1990, height_cm: 165,
          starting_weight_kg: 70, goal_weight_kg: 62, primary_goal: "weight_loss", theme: "system", activity_level: "light",
        },
        current_weight_kg: 70,
        targets: { calories_kcal: 1000, protein_min_g: 90, protein_max_g: 110 },
        preferences: svc.presets[0].preferences,
        start_with: "manual",
        screening: {
          pregnant_or_breastfeeding: false, eating_disorder_history: false, diabetes: false, glucose_lowering_medication: false,
          kidney_disease: false, glp1_medication: false, medical_supervision: false, notes: null, accept_disclaimer: true,
        },
        acknowledged: true,
      })).rejects.toMatchObject({ status: 422 });
      const [p] = await admin`select count(*)::int as n from health_screening where user_id = ${id}`;
      expect(p.n).toBe(0);
    } finally {
      await admin`delete from auth.users where id = ${id}`;
    }
  });

  it("logs a described meal with items and adjusts the rest of the day", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    let day = await svc.getDay(alice, today);
    const lunch = day.meals.find((m: { slot: string }) => m.slot === "lunch");
    const parsed = await svc.parseFood(alice, { text: "two slices of pepperoni pizza and a small coke" });
    expect(parsed.method).toBe("reference");
    expect(parsed.items).toHaveLength(2);
    day = await svc.runDayAction(alice, today, {
      action: "log_unplanned", description: "Pizza and a Coke", replaces_meal_id: lunch.id,
      kcal: 0, protein_g: 0, carbs_g: null, fat_g: null, nutrition_source: "usda", confidence: "medium",
      items: parsed.items.map((i: Record<string, unknown>) => ({
        name: i.name, quantity: i.quantity, unit: i.unit, kcal: i.kcal, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g,
        nutrition_source: "usda", confidence: i.confidence, grocery_category: i.grocery_category ?? null,
      })),
    });
    expect(day.summary.consumed.kcal).toBeCloseTo(parsed.totals.kcal, 0);
    expect(day.meals.find((m: { id: string }) => m.id === lunch.id).status).toBe("replaced");

    const adj = await svc.getAdjustment(alice, today);
    expect(adj.proposal.status).toBe("adjust");
    const ids = adj.proposal.meals.map((m: { meal_id: string }) => m.meal_id);
    expect(ids.length).toBeGreaterThan(0);
    const before = day.summary.planned.kcal;
    day = await svc.runDayAction(alice, today, { action: "adjust_day", meal_ids: ids });
    expect(day.summary.planned.kcal).toBeLessThan(before);
    const audit = await admin`select count(*)::int as n from meal_adjustments ma join daily_meals dm on dm.id = ma.daily_meal_id where dm.id = any(${ids}) and ma.action = 'adjust'`;
    expect(audit[0].n).toBe(ids.length);
    const again = await svc.getAdjustment(alice, today);
    expect(again.proposal.meals).toEqual([]);
    expect(again.proposal.status).not.toBe("adjust");
  });

  it("suggests replacements and records the chosen option", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const day = await svc.getDay(alice, today);
    const dinner = day.meals.find((m: { slot: string; status: string }) => m.slot === "dinner" && m.status === "planned");
    const s = await svc.suggestReplacements(alice, today, dinner.id, "restaurant", null);
    expect(s.options.length).toBeGreaterThanOrEqual(3);
    expect(s.ai_used).toBe(false);
    const o = s.options[0];
    const after = await svc.runDayAction(alice, today, {
      action: "replace", meal_id: dinner.id, source: "suggestion", suggestion_id: s.suggestion_id, option_id: o.id, name: o.name, lines: o.lines,
    });
    const repl = after.meals.find((m: { replaces_daily_meal_id: string }) => m.replaces_daily_meal_id === dinner.id);
    expect(repl.name).toBe(o.name);
    const [row] = await admin`select status, chosen_option, replacement_daily_meal_id from meal_replacements where id = ${s.suggestion_id}`;
    expect(row.status).toBe("accepted");
    expect(row.replacement_daily_meal_id).toBe(repl.id);
  });

  it("assistant proposals change nothing until confirmed, and only once", async () => {
    const today = (await svc.getDay(bob, "2000-01-01")).today;
    const before = await svc.getDay(bob, today);
    const conv = await svc.sendMessage(bob, { message: "I had 2 eggs and a slice of toast" });
    expect(conv.method).toBe("rules");
    const msg = conv.messages.at(-1);
    expect(msg.pending).toHaveLength(1);
    expect((await svc.getDay(bob, today)).summary.consumed.kcal).toBe(before.summary.consumed.kcal);
    const r = await svc.decideAction(bob, msg.id, msg.pending[0].id, "confirm");
    expect(r.action.status).toBe("done");
    expect(r.day.summary.consumed.kcal).toBeGreaterThan(before.summary.consumed.kcal);
    await expect(svc.decideAction(bob, msg.id, msg.pending[0].id, "confirm")).rejects.toMatchObject({ status: 409 });
    await expect(svc.decideAction(alice, msg.id, msg.pending[0].id, "confirm")).rejects.toMatchObject({ status: 404 });
  });

  it("generates a plan into the import review queue", async () => {
    const r = await svc.generatePlanForUser(bob, { style: "mediterranean", mode: "standard", seed: 3 });
    expect(r.plan.meals.length).toBe(28);
    expect(r.validation.issues.filter((i: { severity: string }) => i.severity === "error")).toEqual([]);
    const [row] = await admin`select source::text, extractor, status from meal_plan_imports where id = ${r.id}`;
    expect(row).toEqual({ source: "generated", extractor: "generator", status: "extracted" });
    await expect(svc.generatePlanForUser(bob, { style: "mediterranean", mode: "ai" })).rejects.toMatchObject({ status: 422 });
  });

  it("finds nearby places for the next planned meal and replaces it with a chosen option", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const r = await svc.findNearby(alice, {
      location: null, query: "10001", category: "greek", radius_m: 3000, open_now: false, max_price: null, vegetarian: false,
      min_rating: null, travel_mode: "walk", max_kcal: null, min_protein_g: null, date: today, meal_id: null,
    });
    expect(r.provider).toBe("demo");
    expect(r.meal).not.toBeNull();
    expect(r.results.length).toBeGreaterThan(0);
    for (const x of r.results) {
      expect(x.place.demo).toBe(true);
      for (const rec of x.recommendations) expect(rec.basis).toBe("typical");
    }
    const { place } = r.results[0];
    const menu = await svc.menuForPlace(alice, { place, text: "Chicken souvlaki with rice $15.95\nGreek salad with feta $11", lookup: false, date: today, meal_id: r.meal.id, max_kcal: null, min_protein_g: null });
    expect(menu.method).toBe("reference");
    expect(menu.recommendations.length).toBeGreaterThan(0);
    await expect(svc.menuForPlace(alice, { place, text: null, lookup: true, date: today, meal_id: r.meal.id, max_kcal: null, min_protein_g: null })).rejects.toMatchObject({ status: 422 });

    const rec = menu.recommendations[0];
    const day = await svc.runDayAction(alice, today, {
      action: "replace", meal_id: r.meal.id, source: "nearby", option_id: rec.id, name: `${rec.item_name} · ${place.name}`, lines: rec.lines,
      nearby: { context: "restaurant", place_name: place.name, basis: rec.basis, source_url: null },
    });
    const repl = day.meals.find((m: { replaces_daily_meal_id: string }) => m.replaces_daily_meal_id === r.meal.id);
    expect(repl.lines[0].kcal).toBe(rec.lines[0].kcal);
    const [row] = await admin`select context, status, chosen_option->>'place_name' as place, replacement_daily_meal_id from meal_replacements where original_daily_meal_id = ${r.meal.id}`;
    expect(row).toMatchObject({ context: "restaurant", status: "accepted", place: place.name, replacement_daily_meal_id: repl.id });
    // Nothing about the location is stored anywhere.
    const leaks = await admin`select count(*)::int as n from meal_replacements where user_id = ${alice} and (options::text ~ '40\.7' or chosen_option::text ~ '40\.7')`;
    expect(leaks[0].n).toBe(0);
  });

  it("saves daily check-ins, merging fields, and refuses future dates", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    await svc.saveCheckIn(alice, { date: today, steps: 6500, water_ml: 1500 });
    const c = await svc.saveCheckIn(alice, { date: today, sleep_hours: 7.5, waist_cm: 98 });
    expect(c.steps).toBe(6500);
    expect(Number(c.sleep_hours)).toBe(7.5);
    expect(Number(c.waist_cm)).toBe(98);
    await expect(svc.saveCheckIn(alice, { date: "2999-01-01", steps: 1 })).rejects.toMatchObject({ status: 400 });
  });

  it("builds analytics for every range from real logs", async () => {
    for (const range of ["week", "month", "3m", "6m", "year"]) {
      const a = await svc.getAnalytics(alice, range);
      expect(a.range).toBe(range);
      expect(a.nutrition.summary.days_total).toBeGreaterThan(0);
      expect(a.bucket).toBe(range === "week" || range === "month" ? "day" : "week");
    }
    const a = await svc.getAnalytics(alice, "week");
    expect(a.nutrition.summary.days_logged).toBeGreaterThan(0);
    expect(a.weight.series.length).toBeGreaterThan(0);
  });

  it("generates and regenerates a weekly report without AI", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const r1 = await svc.generateWeeklyReport(alice, today, { useAI: false });
    expect(r1.generated_by).toBe("rules");
    expect(r1.metrics.metrics.days_logged).toBeGreaterThan(0);
    expect(r1.narrative.length).toBeGreaterThan(0);
    const r2 = await svc.generateWeeklyReport(alice, today, { useAI: false });
    expect(r2.id).toBe(r1.id);
    expect((await svc.listReports(alice)).length).toBe(1);
    expect(await svc.listReports(bob)).toEqual([]);
    await expect(svc.generateWeeklyReport(alice, "2999-01-04", { useAI: false })).rejects.toMatchObject({ status: 400 });
  });

  it("stores reminder choices and only reminds about meals still pending", async () => {
    const s = await svc.getNotificationSettings(alice);
    expect(s.prefs.push).toBe(false);
    const prefs = { ...s.prefs, push: true, meals: { breakfast: true, lunch: true, snack: true, dinner: true }, meal_lead_minutes: 0, quiet: { start: "23:59", end: "00:00" } };
    expect((await svc.saveNotificationPrefs(alice, prefs)).prefs.push).toBe(true);
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const day = await svc.getDay(alice, today);
    const pending = day.meals.find((m: { status: string; scheduled_time: string | null }) => m.status === "planned");
    if (pending) {
      const tz = "America/New_York";
      const [h, mi] = (pending.scheduled_time ?? "12:30").split(":").map(Number);
      // Build a UTC instant that is 5 minutes after the meal in New York today.
      const guess = new Date(`${today}T${String(h).padStart(2, "0")}:${String(mi + 5).padStart(2, "0")}:00Z`);
      const offset = guess.getTime() - new Date(guess.toLocaleString("en-US", { timeZone: tz })).getTime();
      const at = new Date(guess.getTime() + offset);
      const r = await svc.remindersFor(alice, prefs, tz, at);
      expect(r.reminders.some((x: { body: string }) => x.body === pending.name)).toBe(true);
    }
  });

  it("syncs Apple Health samples with a personal token, de-duplicating weights", async () => {
    const { token } = await svc.createHealthToken(alice, "Test phone");
    expect(token).toMatch(/^mmc_/);
    const [stored] = await admin`select token_hash from health_sync_tokens where user_id = ${alice}`;
    expect(stored.token_hash).not.toContain(token);
    expect(await svc.userForToken(token)).toBe(alice);
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    const samples = [
      { type: "weight", value: 208.4, unit: "lb", date: today, id: "hk-1" },
      { type: "steps", value: 9100, date: today },
      { type: "body_fat", value: 0.31, date: today },
      { type: "steps", value: 5, date: "2999-01-01" },
    ];
    const r1 = await svc.ingestHealth(alice, samples);
    expect(r1.saved).toMatchObject({ weight: 1, steps: 1, body_fat: 1 });
    expect(r1.rejected).toBe(1);
    const r2 = await svc.ingestHealth(alice, samples);
    expect(r2.saved.weight).toBeUndefined();
    const c = await svc.getCheckInFor(alice, today);
    expect(c.steps).toBe(9100);
    expect(Number(c.body_fat_pct)).toBe(31);
    expect(Number(c.waist_cm)).toBe(98); // earlier manual value kept
    const [tok] = await svc.listHealthTokens(alice);
    await svc.revokeHealthToken(alice, tok.id);
    await expect(svc.userForToken(token)).rejects.toMatchObject({ status: 401 });
    // Bob can't revoke Alice's tokens.
    const { token: t2 } = await svc.createHealthToken(alice, "Second");
    const [tok2] = await svc.listHealthTokens(alice);
    await svc.revokeHealthToken(bob, tok2.id);
    expect(await svc.userForToken(t2)).toBe(alice);
  });

  it("keeps grocery ticks per week and per user", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    expect((await svc.getGroceryState(alice, today)).updated_at).toBeNull();
    const s = await svc.saveGroceryState(alice, today, { checks: { "feta|g": "bought", "olive oil|ml": "home" }, people: 2 });
    expect(s.checks).toEqual({ "feta|g": "bought", "olive oil|ml": "home" });
    expect(s.people).toBe(2);
    expect(s.updated_at).not.toBeNull();
    expect((await svc.getGroceryState(bob, today)).checks).toEqual({});
  });
  it("remembers the preferred store and caches store matches until the list changes", async () => {
    const today = (await svc.getDay(alice, "2000-01-01")).today;
    expect((await svc.getGroceryState(alice, today)).store).toBeNull();
    await svc.setPreferredStore(alice, "trader_joes");
    expect((await svc.getGroceryState(alice, today)).store).toBe("trader_joes");
    expect((await svc.getGroceryState(bob, today)).store).toBeNull();
    const m = [{ key: "feta|g", section: "dairy" as const, product: "Trader Joe's Feta", availability: "likely" as const }];
    await svc.saveStoreMatches(alice, today, "trader_joes", "h1", m);
    await svc.saveStoreMatches(alice, today, "costco", "h2", []);
    expect(await svc.getStoreMatches(alice, today, "trader_joes", "h1")).toEqual(m);
    expect(await svc.getStoreMatches(alice, today, "trader_joes", "other")).toBeNull();
    expect(await svc.getStoreMatches(bob, today, "trader_joes", "h1")).toBeNull();
    expect((await svc.getGroceryState(alice, today)).checks).toEqual({ "feta|g": "bought", "olive oil|ml": "home" });
    await svc.setPreferredStore(alice, null);
    expect((await svc.getGroceryState(alice, today)).store).toBeNull();
  });
  it("schedules a plan from a start date, with or without weekly repeat", async () => {
    const { addDays } = await import("@/lib/dates");
    const today = (await svc.getDay(bob, "2000-01-01")).today;
    const id = await svc.addSamplePlan(bob);
    const start = addDays(today, 3);
    await expect(svc.activateTemplate(bob, id, { starts_on: addDays(today, -1) })).rejects.toThrow(/today or a later date/);

    await svc.activateTemplate(bob, id, { starts_on: start, repeats_weekly: false });
    expect((await svc.getDay(bob, addDays(start, -1))).meals).toHaveLength(0);
    expect((await svc.getDay(bob, start)).meals.length).toBeGreaterThan(0);
    expect((await svc.getDay(bob, addDays(start, 6))).meals.length).toBeGreaterThan(0);
    expect((await svc.getDay(bob, addDays(start, 7))).meals).toHaveLength(0);
    let listed = (await svc.listTemplates(bob)).find((t: { id: string }) => t.id === id);
    expect(listed.schedule).toMatchObject({ starts_on: start, ends_on: addDays(start, 6), state: "upcoming", repeats_weekly: false });

    await svc.activateTemplate(bob, id, { starts_on: start, repeats_weekly: true });
    expect((await svc.getDay(bob, addDays(start, 7))).meals.length).toBeGreaterThan(0);
    expect((await svc.getDay(bob, addDays(start, 70))).meals.length).toBeGreaterThan(0);

    // A second plan scheduled later takes over from its start date; the first runs until the day before.
    const second = await svc.duplicateTemplate(bob, id, "Second");
    await svc.activateTemplate(bob, second, { starts_on: addDays(start, 14) });
    const day13 = await svc.getDay(bob, addDays(start, 13));
    const day14 = await svc.getDay(bob, addDays(start, 14));
    expect(day13.template_id).toBe(id);
    expect(day14.template_id).toBe(second);
    listed = (await svc.listTemplates(bob)).find((t: { id: string }) => t.id === id);
    expect(listed.schedule.ends_on).toBe(addDays(start, 13));
    await expect(svc.archiveTemplate(bob, id)).rejects.toThrow(/still scheduled/);

    // Moving the second plan earlier than the first unschedules the first.
    await svc.activateTemplate(bob, second, { starts_on: today });
    expect((await svc.getDay(bob, addDays(today, 1))).template_id).toBe(second);
    listed = (await svc.listTemplates(bob)).find((t: { id: string }) => t.id === id);
    expect(listed.schedule.state).toBe("unscheduled");
  });
  it("saves the new food preferences and uses them when generating a plan", async () => {
    const { updatePreferences } = await import("@/lib/services/profile");
    const { generatePlanForUser } = await import("@/lib/services/suggestions");
    const { usesAnyMethod } = await import("@/lib/suggest/methods");
    await svc.withUser(bob, (tx: postgres.Sql) => updatePreferences(tx as never, bob, {
      ...svc.presets[0].preferences, disliked_cuisines: ["Mexican"], must_have_foods: ["lentils"], avoid_cooking_methods: ["Grilling"],
    }));
    const [row] = await admin`select disliked_cuisines, must_have_foods from user_preferences where user_id = ${bob}`;
    expect(row).toEqual({ disliked_cuisines: ["Mexican"], must_have_foods: ["lentils"] });
    const r = await generatePlanForUser(bob, { style: "high-protein", mode: "standard" });
    const meals = r.plan.meals as { name: string; instructions: string | null; ingredients: { name: string }[] }[];
    expect(meals.some((m) => /lentil/i.test([m.name, ...m.ingredients.map((i) => i.name)].join(" ")))).toBe(true);
    expect(meals.some((m) => usesAnyMethod(`${m.name} ${m.instructions ?? ""}`, ["Grilling"]))).toBe(false);
  });
});
