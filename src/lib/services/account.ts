import "server-only";
import { createClient } from "@supabase/supabase-js";
import { db, withUser } from "../db/client";
import { env } from "../env";
import { deleteUserFiles } from "./storage";

const USER_TABLES = [
  "user_preferences", "nutrition_targets", "meal_plan_imports", "meal_plan_templates", "meals", "meal_ingredients",
  "daily_meal_plans", "daily_meals", "daily_meal_ingredients", "consumption_logs", "consumption_log_items",
  "meal_replacements", "meal_adjustments", "weight_measurements", "body_measurements", "activity_logs", "grocery_lists",
  "grocery_list_items", "favorite_meals", "ai_conversations", "ai_messages", "weekly_reports", "health_screening",
] as const;

/** Every row the user owns, as JSON. RLS guarantees only their rows are read. */
export async function exportUserData(userId: string) {
  return withUser(userId, async (tx) => {
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), format: "mymeal-compass/v1" };
    out.profile = (await tx`select * from profiles where id = ${userId}`)[0] ?? null;
    for (const t of USER_TABLES) {
      out[t] = await tx.unsafe(`select * from ${t} where user_id = $1`, [userId]);
    }
    out.food_items = await tx`select * from food_items where owner_id = ${userId}`;
    out.notification_log = await tx`select * from notification_log where user_id = ${userId}`;
    // Device and token records without their secrets.
    out.push_subscriptions = await tx`select id, user_agent, created_at, last_success_at from push_subscriptions where user_id = ${userId}`;
    out.health_sync_tokens = await tx`select id, label, created_at, last_used_at, revoked_at from health_sync_tokens where user_id = ${userId}`;
    return out;
  });
}

/** Permanently delete the account. Cascades from auth.users remove every row. */
export async function deleteAccount(userId: string) {
  await deleteUserFiles(userId);
  if (env.authMode === "supabase") {
    const admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false } });
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error(`Account deletion failed: ${error.message}`);
  } else {
    await db()`delete from auth.users where id = ${userId}`;
  }
}
