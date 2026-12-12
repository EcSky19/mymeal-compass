import "server-only";
import OpenAI from "openai";
import { env } from "../env";

let client: OpenAI | null = null;

export function openai(): OpenAI {
  if (!env.openaiApiKey) throw new Error("OPENAI_API_KEY is not configured");
  client ??= new OpenAI({ apiKey: env.openaiApiKey });
  return client;
}
