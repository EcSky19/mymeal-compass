import type { GroceryCategory } from "../nutrition/types";
import type { GroceryItem } from "../nutrition/grocery";
import { costcoPack, sectionFor, STORES, storeSearchUrl, type SectionId, type StoreId } from "./profiles";

/** What the AI (or nothing) adds to one item for one store. */
export interface StoreMatch {
  key: string;
  section?: SectionId;
  /** A specific product to look for, e.g. "Kirkland Signature Boneless Skinless Chicken Breasts". */
  product?: string | null;
  pack?: string | null;
  packs?: number | null;
  availability?: "likely" | "check" | "unlikely";
  /** What to buy instead when it's unlikely to be stocked. */
  swap?: string | null;
  note?: string | null;
}

export interface TailoredItem extends GroceryItem {
  section: SectionId;
  product: string | null;
  pack: string | null;
  packs: number | null;
  availability: "likely" | "check" | "unlikely" | null;
  swap: string | null;
  note: string | null;
  searchUrl: string;
}

export interface TailoredList {
  store: StoreId;
  sections: { id: SectionId; label: string; items: TailoredItem[] }[];
}

/**
 * Re-sorts a grocery list into a chain's sections, in walking order, with pack sizes for bulk
 * clubs and a search link per item. AI matches, when given, refine section, product and pack.
 */
export function tailorList(
  store: StoreId,
  groups: { category: GroceryCategory; items: GroceryItem[] }[],
  matches: StoreMatch[] = [],
): TailoredList {
  const profile = STORES[store];
  const byKey = new Map(matches.map((m) => [m.key, m]));
  const items: TailoredItem[] = groups.flatMap((g) => g.items.map((i) => {
    const m = byKey.get(i.key);
    const bulk = profile.bulk ? costcoPack(i.name, i) : null;
    const query = m?.availability === "unlikely" && m.swap ? m.swap : i.name;
    return {
      ...i,
      section: m?.section ?? sectionFor(i.name, g.category),
      product: m?.product?.trim() || null,
      pack: m?.pack?.trim() || bulk?.pack || null,
      packs: m?.packs ?? bulk?.packs ?? null,
      availability: m?.availability ?? null,
      swap: m?.swap?.trim() || null,
      note: m?.note?.trim() || null,
      searchUrl: storeSearchUrl(store, query),
    };
  }));
  return {
    store,
    sections: profile.sections
      .map((s) => ({ ...s, items: items.filter((i) => i.section === s.id).sort((a, b) => a.name.localeCompare(b.name)) }))
      .filter((s) => s.items.length),
  };
}

/** Stable fingerprint of the items, so AI matches are reused until the list changes. */
export function listFingerprint(store: StoreId, items: { key: string; us: string }[]) {
  const s = `${store}\n${items.map((i) => `${i.key}=${i.us}`).sort().join("\n")}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
