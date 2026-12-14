import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.ANTHROPIC_API_KEY = "test-key";
const { matchStoreItems } = await import("../store-list");

describe("store matching", () => {
  it("sends only names and amounts, and drops unknown keys and swaps for stocked items", async () => {
    let req: { messages: { content: string }[]; system: string } | null = null;
    const client = { beta: { messages: { create: async () => ({}), parse: async (r: never) => {
      req = r;
      return { stop_reason: "end_turn", content: [], parsed_output: { items: [
        { key: "salmon|mass|", section: "seafood", product: "365 Atlantic Salmon Fillet", pack: "1 lb", packs: 1, availability: "likely", swap: "Cod", note: null },
        { key: "made-up", section: "other", product: null, pack: null, packs: null, availability: "likely", swap: null, note: null },
      ] } };
    } } } } as never;
    const out = await matchStoreItems("whole_foods", [{ key: "salmon|mass|", name: "Salmon", us: "10 oz", metric: "283 g" }], client);
    expect(out).toHaveLength(1);
    expect(out[0].swap).toBeNull();
    expect(req!.messages[0].content).toContain("Whole Foods Market");
    expect(req!.messages[0].content).toContain("normal retail pack sizes");
  });
});
