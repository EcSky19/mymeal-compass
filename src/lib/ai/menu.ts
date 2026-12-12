import "server-only";
import type OpenAI from "openai";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { env } from "../env";
import type { MenuItem } from "../places/recommend";
import { openai } from "./openai";

type Client = Pick<OpenAI, "responses">;

const menuItem = z.object({
  name: z.string().describe("exactly as written on the menu"),
  description: z.string().nullable(),
  price_text: z.string().nullable().describe("the price exactly as printed, or null if not shown"),
  published_kcal: z.number().nullable().describe("calories published by the business for this item, else null"),
  published_protein_g: z.number().nullable(),
  estimated_kcal: z.number().describe("your estimate for a typical serving"),
  estimated_protein_g: z.number(),
  estimated_carbs_g: z.number().nullable(),
  estimated_fat_g: z.number().nullable(),
  confidence: z.enum(["medium", "low"]),
  assumption: z.string().nullable().describe("main assumption about portion or recipe, under 12 words"),
  source_url: z.string().nullable().describe("the page where you saw this item; null for pasted menus"),
});
const menuResult = z.object({ items: z.array(menuItem), found_menu: z.boolean() });

const LOOKUP = `You find real menu items for one specific business using web search.
- Only list items you actually saw on the business's own website, its online ordering page, or a reputable menu listing for this exact location. Give that page as source_url.
- Never invent items, prices or nutrition. If you can't find the menu, return found_menu=false and no items.
- published_kcal/published_protein_g only when the business itself publishes them; otherwise null.
- Also give your own estimate of calories and protein for a typical serving of each item.
- At most 25 items; prefer mains, bowls, plates, salads, wraps and sandwiches.`;

const ESTIMATE = `The user pasted items from a real menu. For each item, estimate calories, protein, carbs and fat for a typical restaurant serving.
- Keep the names and prices exactly as given; do not add items.
- published_kcal/published_protein_g only if the pasted text itself states them.
- source_url is always null.`;

function host(u: string): string | null {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** URLs the model actually cited from search results. */
function citedHosts(res: OpenAI.Responses.Response): Set<string> {
  const hosts = new Set<string>();
  for (const o of res.output) {
    if (o.type !== "message") continue;
    for (const c of o.content) {
      if (c.type !== "output_text") continue;
      for (const a of c.annotations ?? []) if (a.type === "url_citation") { const h = host(a.url); if (h) hosts.add(h); }
    }
  }
  return hosts;
}

function toMenuItem(i: z.infer<typeof menuItem>, sourceUrl: string | null): MenuItem {
  const pub = i.published_kcal != null && i.published_kcal > 0 && i.published_protein_g != null;
  const r1 = (n: number | null) => (n == null ? null : Math.max(0, Math.round(n * 10) / 10));
  return {
    name: i.name.trim().slice(0, 120),
    description: i.description?.trim().slice(0, 300) || null,
    price_text: i.price_text?.trim().slice(0, 20) || null,
    kcal: pub ? r1(i.published_kcal) : r1(i.estimated_kcal),
    protein_g: pub ? r1(i.published_protein_g) : r1(i.estimated_protein_g),
    carbs_g: pub ? null : r1(i.estimated_carbs_g),
    fat_g: pub ? null : r1(i.estimated_fat_g),
    published: pub,
    confidence: pub ? "high" : i.confidence,
    source_url: sourceUrl,
    assumption: pub ? null : i.assumption,
  };
}

/**
 * Look up a business's menu online. Only the business's name, address and website are sent.
 * An item is kept only if its source page is on a site the model cited or the business's own
 * website, so nothing unsourced reaches the user.
 */
export async function lookupMenuWithAI(place: { name: string; address: string | null; website: string | null }, client: Client = openai()): Promise<{ items: MenuItem[]; dropped: number }> {
  const res = await client.responses.parse({
    model: env.openaiModel,
    instructions: LOOKUP,
    tools: [{ type: "web_search" }],
    input: [{ role: "user", content: `Business: ${place.name}\nAddress: ${place.address ?? "unknown"}\nWebsite: ${place.website ?? "unknown"}` }],
    text: { format: zodTextFormat(menuResult, "menu") },
  });
  const parsed = res.output_parsed;
  if (!parsed?.found_menu) return { items: [], dropped: 0 };
  const allowed = citedHosts(res as unknown as OpenAI.Responses.Response);
  const own = place.website ? host(place.website) : null;
  if (own) allowed.add(own);
  let dropped = 0;
  const items: MenuItem[] = [];
  for (const i of parsed.items.slice(0, 25)) {
    const h = i.source_url ? host(i.source_url) : null;
    if (!h || ![...allowed].some((a) => h === a || h.endsWith(`.${a}`))) {
      dropped++;
      continue;
    }
    items.push(toMenuItem(i, i.source_url));
  }
  return { items, dropped };
}

/** Estimate nutrition for items the user pasted from a real menu. */
export async function estimateMenuWithAI(items: { name: string; description: string | null; price_text: string | null }[], client: Client = openai()): Promise<MenuItem[]> {
  const text = items.map((i) => `- ${i.name}${i.description ? ` — ${i.description}` : ""}${i.price_text ? ` (${i.price_text})` : ""}`).join("\n");
  const res = await client.responses.parse({
    model: env.openaiModel,
    instructions: ESTIMATE,
    input: [{ role: "user", content: text.slice(0, 6000) }],
    text: { format: zodTextFormat(menuResult, "menu") },
  });
  const parsed = res.output_parsed;
  if (!parsed) throw new Error("No estimate returned");
  // Keep only items that were actually pasted (by name), with the pasted price.
  const byName = new Map(items.map((i) => [i.name.toLowerCase(), i]));
  return parsed.items
    .filter((i) => byName.has(i.name.trim().toLowerCase()))
    .map((i) => ({ ...toMenuItem({ ...i, price_text: byName.get(i.name.trim().toLowerCase())!.price_text }, null) }));
}
