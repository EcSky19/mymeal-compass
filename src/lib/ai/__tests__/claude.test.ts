import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.ANTHROPIC_API_KEY = "test-key";

const { imageBlock, baseRequest, parseStructured } = await import("../claude");
const { parseFoodWithAI } = await import("../parse-food");

describe("Claude helpers", () => {
  it("turns data URLs into image blocks and rejects other types", () => {
    expect(imageBlock("data:image/jpg;base64,AAAA")).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } });
    expect(imageBlock("data:image/heic;base64,AAAA")).toBeNull();
    expect(imageBlock("https://example.com/x.png")).toBeNull();
  });

  it("defaults to Claude Opus 5.5 with the server-side refusal fallback", () => {
    expect(baseRequest()).toEqual({ model: "claude-opus-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  });

  it("refuses to use a refused or truncated response", async () => {
    const z = (await import("zod")).z;
    const client = (stop: string) => ({ beta: { messages: { parse: async () => ({ stop_reason: stop, parsed_output: { a: 1 }, content: [] }), create: async () => ({}) } } }) as never;
    await expect(parseStructured({ system: "s", content: "c", schema: z.object({ a: z.number() }) }, client("refusal"))).rejects.toThrow(/declined/);
    await expect(parseStructured({ system: "s", content: "c", schema: z.object({ a: z.number() }) }, client("max_tokens"))).rejects.toThrow(/too long/);
    await expect(parseStructured({ system: "s", content: "c", schema: z.object({ a: z.number() }) }, client("end_turn"))).resolves.toEqual({ a: 1 });
  });

  it("sends a food photo as an image block with a structured-output schema", async () => {
    let req: Record<string, unknown> = {};
    const client = {
      beta: {
        messages: {
          create: async () => ({}),
          parse: async (r: Record<string, unknown>) => {
            req = r;
            return {
              stop_reason: "end_turn",
              content: [],
              parsed_output: {
                items: [{ name: "Grilled chicken breast", quantity: 150, unit: "g", grams: 150, kcal: 240, protein_g: 45, carbs_g: 0, fat_g: 5, basis: "typical_recipe", confidence: "medium", assumption: null }],
                clarifying_question: null,
              },
            };
          },
        },
      },
    } as never;
    const r = await parseFoodWithAI({ imageDataUrl: "data:image/png;base64,AAAA" }, client);
    const msg = (req.messages as { content: { type: string }[] }[])[0];
    expect(msg.content[0].type).toBe("image");
    expect(req.model).toBe("claude-opus-5-5");
    expect((req.output_config as { format: { type: string } }).format.type).toBe("json_schema");
    expect(r.items[0].protein_g).toBeGreaterThan(30);
  });
});
