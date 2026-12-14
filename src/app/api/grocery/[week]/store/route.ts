import { z } from "zod";
import { body, HttpError, rateLimit, route } from "@/lib/api";
import { dateParam } from "@/lib/validators";
import { features } from "@/lib/env";
import { STORE_IDS } from "@/lib/stores/profiles";
import { listFingerprint } from "@/lib/stores/tailor";
import { matchStoreItems } from "@/lib/ai/store-list";
import { AIUnavailable } from "@/lib/ai/claude";
import { getStoreMatches, saveStoreMatches } from "@/lib/services/grocery";

const schema = z.object({
  store: z.enum(STORE_IDS as [string, ...string[]]),
  items: z.array(z.object({
    key: z.string().max(200),
    name: z.string().trim().min(1).max(200),
    us: z.string().max(40),
    metric: z.string().max(40).nullable(),
  })).min(1).max(250),
});

/** AI product matches for this week's list at one chain. Cached until the list changes. */
export const POST = route<{ week: string }>(async ({ user, req, params }) => {
  const week = dateParam(params.week);
  const a = await body(req, schema);
  const store = a.store as (typeof STORE_IDS)[number];
  if (!features.ai()) return { ai: false, matches: [] };
  const hash = listFingerprint(store, a.items);
  const cached = await getStoreMatches(user.id, week, store, hash);
  if (cached) return { ai: true, matches: cached, cached: true };
  await rateLimit(user.id, "store_list", 20, 3600);
  try {
    const matches = await matchStoreItems(store, a.items);
    await saveStoreMatches(user.id, week, store, hash, matches);
    return { ai: true, matches };
  } catch (e) {
    if (e instanceof AIUnavailable) throw new HttpError(502, "Couldn't match items to this store right now. The basic store list still works.", "ai_unavailable");
    throw e;
  }
});
