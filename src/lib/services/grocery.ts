import "server-only";
import { withUser } from "../db/client";
import { weekStart } from "../dates";

export type GroceryChecks = Record<string, "bought" | "home">;

/** Saved checkbox state for a week's list, synced across devices. The list itself is computed from the plan. */
export async function getGroceryState(userId: string, week: string) {
  const start = weekStart(week);
  return withUser(userId, async (tx) => {
    const [row] = await tx`select checks, servings_multiplier, updated_at from grocery_lists where week_start = ${start}`;
    return { week_start: start, checks: (row?.checks ?? {}) as GroceryChecks, people: row ? Number(row.servings_multiplier) : 1, updated_at: row?.updated_at ?? null };
  });
}

export async function saveGroceryState(userId: string, week: string, s: { checks: GroceryChecks; people: number }) {
  const start = weekStart(week);
  await withUser(userId, (tx) => tx`
    insert into grocery_lists (user_id, week_start, servings_multiplier, checks)
    values (${userId}, ${start}, ${s.people}, ${tx.json(s.checks as never)})
    on conflict (user_id, week_start) do update set servings_multiplier = excluded.servings_multiplier, checks = excluded.checks`);
  return getGroceryState(userId, start);
}
