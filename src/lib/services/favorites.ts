import "server-only";
import { withUser } from "../db/client";
import { plannedTotals } from "../nutrition/calc";
import { EngineError } from "../nutrition/engine";

export async function listFavorites(userId: string) {
  return withUser(userId, (tx) => tx`select * from favorite_meals where user_id = ${userId} order by created_at desc`);
}

/** Save a daily meal (or template meal) as a favorite snapshot. */
export async function saveFavorite(userId: string, src: { daily_meal_id?: string; template_meal_id?: string }) {
  return withUser(userId, async (tx) => {
    let meal, lines;
    if (src.daily_meal_id) {
      [meal] = await tx`select id, name, slot, instructions, image_url, source_meal_id from daily_meals where id = ${src.daily_meal_id}`;
      lines = await tx`select * from daily_meal_ingredients where daily_meal_id = ${src.daily_meal_id} order by position`;
      // Projected (future) days show template meal ids.
      if (!meal) src = { template_meal_id: src.daily_meal_id };
    }
    if (!meal && src.template_meal_id) {
      [meal] = await tx`select id, name, slot, instructions, image_url, id as source_meal_id from meals where id = ${src.template_meal_id}`;
      lines = await tx`select * from meal_ingredients where meal_id = ${src.template_meal_id} order by position`;
    }
    if (!meal || !lines) throw new EngineError("Meal not found", "not_found");
    const [dupe] = await tx`select id from favorite_meals where user_id = ${userId} and name = ${meal.name}`;
    if (dupe) return dupe.id as string;
    const ingredients = lines.map((l) => ({
      name: l.name, quantity: l.quantity, unit: l.unit, portion_text: l.portion_text, grams: l.grams, kcal: l.kcal, protein_g: l.protein_g,
      carbs_g: l.carbs_g, fat_g: l.fat_g, nutrition_source: l.nutrition_source, confidence: l.confidence, grocery_category: l.grocery_category,
    }));
    const totals = plannedTotals(ingredients as never);
    const [row] = await tx`
      insert into favorite_meals (user_id, name, slot, instructions, image_url, ingredients, kcal, protein_g, source_meal_id)
      values (${userId}, ${meal.name}, ${meal.slot}, ${meal.instructions}, ${meal.image_url}, ${tx.json(ingredients)}, ${totals.kcal},
        ${totals.protein_g}, ${meal.source_meal_id})
      returning id`;
    return row.id as string;
  });
}

export async function deleteFavorite(userId: string, id: string) {
  return withUser(userId, (tx) => tx`delete from favorite_meals where id = ${id}`);
}

export async function getFavorite(userId: string, id: string) {
  return withUser(userId, async (tx) => {
    const [f] = await tx`select * from favorite_meals where id = ${id}`;
    if (!f) throw new EngineError("Favorite not found", "not_found");
    return f;
  });
}
