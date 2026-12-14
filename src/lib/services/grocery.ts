import "server-only";
import { withUser } from "../db/client";
import { weekStart } from "../dates";
import { isStoreId, type StoreId } from "../stores/profiles";
import type { StoreMatch } from "../stores/tailor";

export type GroceryChecks = Record<string, "bought" | "home">;

/** Saved checkbox state for a week's list, synced across devices. The list itself is computed from the plan. */
export async function getGroceryState(userId: string, week: string) {
  const start = weekStart(week);
  return withUser(userId, async (tx) => {
    const [row] = await tx`select checks, servings_multiplier, updated_at from grocery_lists where week_start = ${start}`;
    const [pref] = await tx`select preferred_store from user_preferences where user_id = ${userId}`;
    const store = isStoreId(pref?.preferred_store) ? pref.preferred_store : null;
    return { week_start: start, checks: (row?.checks ?? {}) as GroceryChecks, people: row ? Number(row.servings_multiplier) : 1, store, updated_at: row?.updated_at ?? null };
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

/** The chain the user shops at, or null for "any store". */
export async function setPreferredStore(userId: string, store: StoreId | null) {
  await withUser(userId, (tx) => tx`
    insert into user_preferences (user_id, preferred_store) values (${userId}, ${store})
    on conflict (user_id) do update set preferred_store = excluded.preferred_store`);
  return { store };
}

/** Cached AI matches for this week's list at a chain, if the list hasn't changed since. */
export async function getStoreMatches(userId: string, week: string, store: StoreId, hash: string): Promise<StoreMatch[] | null> {
  const start = weekStart(week);
  return withUser(userId, async (tx) => {
    const [row] = await tx`select store_matches -> ${store} as m from grocery_lists where week_start = ${start}`;
    const m = row?.m as { hash?: string; items?: StoreMatch[] } | null;
    return m && m.hash === hash && Array.isArray(m.items) ? m.items : null;
  });
}

export async function saveStoreMatches(userId: string, week: string, store: StoreId, hash: string, items: StoreMatch[]) {
  const start = weekStart(week);
  const entry = { [store]: { hash, items, at: new Date().toISOString() } };
  await withUser(userId, (tx) => tx`
    insert into grocery_lists (user_id, week_start, store_matches) values (${userId}, ${start}, ${tx.json(entry as never)})
    on conflict (user_id, week_start) do update set store_matches = grocery_lists.store_matches || excluded.store_matches`);
}
