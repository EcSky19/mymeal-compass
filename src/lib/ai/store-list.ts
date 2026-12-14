import "server-only";
import { z } from "zod";
import { STORES, type SectionId, type StoreId } from "../stores/profiles";
import type { StoreMatch } from "../stores/tailor";
import { claude, parseStructured, type Client } from "./claude";

const SECTIONS = ["produce", "meat", "seafood", "dairy", "bakery", "pantry", "nuts_snacks", "oils_spices", "frozen", "other"] as const satisfies readonly SectionId[];

const result = z.object({
  items: z.array(z.object({
    key: z.string().describe("the key exactly as given"),
    section: z.enum(SECTIONS),
    product: z.string().nullable().describe("a product this chain typically sells for this item, store brand first; null if unsure"),
    pack: z.string().nullable().describe("typical pack size at this chain, e.g. '16 oz bag'; null if unsure"),
    packs: z.number().int().min(1).max(20).nullable().describe("how many packs cover the amount needed; null if unsure"),
    availability: z.enum(["likely", "check", "unlikely"]),
    swap: z.string().nullable().describe("only when availability is unlikely: the closest thing this chain does sell"),
    note: z.string().nullable().describe("under 12 words, only if useful (e.g. 'freeze half')"),
  })),
});

const SYSTEM = `You help someone shop a meal plan's grocery list at one specific US grocery chain.
For every item, say where it usually sits in that chain's stores, a product the chain typically sells for it (prefer the house brand), the typical pack size and how many packs cover the amount needed.
- Use only what you know about the chain in general. You can't see live inventory, so never claim certainty: availability "likely" means the chain normally carries it, "check" means some stores or seasons do, "unlikely" means it usually doesn't. For "unlikely", give the closest swap it does sell.
- Product names must be plausible real products of that chain. If you don't know one, return null rather than inventing a name.
- For regular supermarkets (anything but a warehouse club), use their normal retail pack sizes, never bulk sizes.
- For bulk clubs, say when a pack is much bigger than needed and whether it freezes or keeps.
- Keep the key exactly as given. Return one entry per item.`;

/** AI matches for a list at one chain. Only item names and amounts are sent. */
export async function matchStoreItems(
  store: StoreId,
  items: { key: string; name: string; us: string; metric: string | null }[],
  client?: Client,
): Promise<StoreMatch[]> {
  const p = STORES[store];
  const content = `Chain: ${p.name} (house brand: ${p.brand}; ${p.bulk ? "bulk warehouse club" : "regular supermarket, normal retail pack sizes"})\n\nItems needed this week:\n` +
    items.map((i) => `- key=${JSON.stringify(i.key)} | ${i.name} | ${i.us}${i.metric ? ` (${i.metric})` : ""}`).join("\n");
  const parsed = await parseStructured({ system: SYSTEM, content, schema: result, maxTokens: 16000, effort: "low" }, client ?? claude());
  if (!parsed) return [];
  const keys = new Set(items.map((i) => i.key));
  return parsed.items
    .filter((m) => keys.has(m.key))
    .map((m) => ({
      ...m,
      product: m.product?.slice(0, 120) ?? null,
      pack: m.pack?.slice(0, 60) ?? null,
      swap: m.availability === "unlikely" ? m.swap?.slice(0, 120) ?? null : null,
      note: m.note?.slice(0, 120) ?? null,
    }));
}
