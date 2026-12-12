import "server-only";
import { withUser } from "../db/client";

/** Actual consumption history (never modified by plan changes). */
export async function getHistory(userId: string, from: string, to: string) {
  return withUser(userId, async (tx) => {
    const logs = await tx`
      select l.id, l.log_date, l.consumed_at, l.description, l.kcal, l.protein_g, l.carbs_g, l.fat_g, l.is_unplanned,
        l.nutrition_source, l.confidence, l.revision, dm.slot, dm.status
      from consumption_logs l left join daily_meals dm on dm.id = l.daily_meal_id
      where l.log_date between ${from} and ${to} and l.voided_at is null
      order by l.log_date desc, l.consumed_at desc`;
    const days = await tx`
      select p.plan_date, p.target_calories_kcal, p.target_protein_min_g,
        coalesce((select sum(kcal) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null), 0) as kcal,
        coalesce((select sum(protein_g) from consumption_logs c where c.daily_plan_id = p.id and c.voided_at is null), 0) as protein_g
      from daily_meal_plans p where p.plan_date between ${from} and ${to} order by p.plan_date desc`;
    return { logs, days };
  });
}
