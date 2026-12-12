import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "../env";

let instance: Anthropic | null = null;

/** Claude API client (server only). */
export function claude(): Anthropic {
  if (!env.anthropicApiKey) throw new Error("ANTHROPIC_API_KEY is not configured");
  instance ??= new Anthropic({ apiKey: env.anthropicApiKey });
  return instance;
}

/** What the AI helpers need from the client; tests pass a fake. */
export type Client = { beta: { messages: Pick<Anthropic["beta"]["messages"], "parse" | "create"> } };
export type UserContent = string | Anthropic.Beta.BetaContentBlockParam[];
export type Effort = "low" | "medium" | "high";

/** Models that support the server-side refusal fallback. */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

/** Shared request options: model, and the server-side fallback where the model supports it. */
export function baseRequest() {
  const model = env.anthropicModel;
  return FALLBACK_MODELS.has(model)
    ? { model, betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const }
    : { model };
}

export class AIUnavailable extends Error {}

/** Throws a friendly error for responses that can't be used. */
export function checkStop(res: { stop_reason: string | null }) {
  if (res.stop_reason === "refusal") throw new AIUnavailable("The AI declined this request");
  if (res.stop_reason === "max_tokens") throw new AIUnavailable("The AI response was too long");
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/** A data URL ("data:image/png;base64,...") as a Claude image block, or null if unsupported. */
export function imageBlock(dataUrl: string): Anthropic.Beta.BetaImageBlockParam | null {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const media = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  if (!IMAGE_TYPES.has(media)) return null;
  return { type: "image", source: { type: "base64", media_type: media as "image/png", data: m[2] } };
}

/** A PDF as a Claude document block (Claude reads the pages, including scanned ones). */
export function pdfBlock(bytes: Uint8Array): Anthropic.Beta.BetaRequestDocumentBlock {
  return { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(bytes).toString("base64") } };
}

/** One structured-output call: returns data validated against the zod schema, or null. */
export async function parseStructured<S extends z.ZodType>(
  opts: { system: string; content: UserContent; schema: S; maxTokens?: number; effort?: Effort },
  client: Client = claude(),
): Promise<z.infer<S> | null> {
  const res = await client.beta.messages.parse({
    ...baseRequest(),
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    messages: [{ role: "user", content: opts.content }],
    output_config: { format: betaZodOutputFormat(opts.schema), ...(opts.effort ? { effort: opts.effort } : {}) },
  });
  checkStop(res);
  return (res.parsed_output ?? null) as z.infer<S> | null;
}

/** Plain-text reply. */
export async function textReply(opts: { system: string; content: UserContent; maxTokens?: number; effort?: Effort }, client: Client = claude()): Promise<string> {
  const res = await client.beta.messages.create({
    ...baseRequest(),
    max_tokens: opts.maxTokens ?? 4000,
    system: opts.system,
    messages: [{ role: "user", content: opts.content }],
    ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
  });
  checkStop(res);
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
}
