import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { env } from "../env";
import { baseRequest, claude, type Client } from "../ai/claude";
import { kcalText } from "./text";
import { daySnapshot, runTool, TOOL_DEFS, weekSnapshot, type PendingAction, type ToolContext } from "./tools";

/** The tool definitions in the Claude API's shape. Arguments are checked again in runTool. */
const TOOLS: Anthropic.Beta.BetaTool[] = TOOL_DEFS.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: t.parameters as unknown as Anthropic.Beta.BetaTool.InputSchema,
}));

export interface AssistantReply {
  text: string;
  pending: PendingAction[];
  tool_calls: { name: string; args: unknown }[];
  method: "ai" | "rules";
}

const SYSTEM = `You are the nutrition assistant in MyMeal Compass, a meal-plan and weight-management app.
You help the user follow their own meal plan, adapt their day, and choose foods that fit their targets.

How to work:
- Always look up real data with the tools before answering questions about their day, week, plan or preferences. Never guess numbers.
- All arithmetic comes from tools. Don't compute totals yourself.
- To change anything (log food, replace a meal, adjust portions, mark a meal eaten), call a propose_* tool. The app shows the proposal with Confirm / No thanks buttons. Never claim something was saved.
- Offer at least three options when suggesting replacements (use suggest_replacements).
- Keep answers short, warm and practical: 2–5 sentences or a short list. Use kcal and g.

Safety (always):
- Never suggest skipping meals, fasting to compensate, extreme restriction, purging, or exercise to "burn off" food. Occasional deviations are normal.
- Respect allergies strictly and never suggest excluded foods (see get_preferences).
- Never invent restaurants, businesses, menu items, prices or opening hours. Describe what to look for instead.
- You can't see nearby businesses. For real places near them, point the user to Explore → "Find food near me", which lists real places from Google with options sized to their plan.
- You don't give medical advice. For medical questions, symptoms, medications or eating-disorder concerns, encourage them to talk to a doctor or registered dietitian. If someone mentions self-harm or crisis, encourage them to contact local emergency services or a crisis line right away.`;

/**
 * One assistant turn with tool calling. `history` holds earlier user/assistant text only.
 */
export async function runAssistantAI(
  ctx: ToolContext,
  history: { role: "user" | "assistant"; content: string }[],
  message: string,
  client?: Client,
  maxRounds = 6,
): Promise<AssistantReply> {
  const c = client ?? claude();
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history.slice(-12)) {
    // The API needs a user turn first; consecutive same-role turns are merged by the API.
    if (!messages.length && m.role === "assistant") continue;
    messages.push({ role: m.role, content: m.content });
  }
  messages.push({ role: "user", content: `${message}\n\n(Today is ${ctx.today}.)` });
  const calls: AssistantReply["tool_calls"] = [];
  for (let round = 0; round < maxRounds; round++) {
    const res = await c.beta.messages.create({
      ...baseRequest(),
      max_tokens: 8000,
      system: SYSTEM,
      messages,
      tools: TOOLS,
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
      output_config: { effort: "medium" },
    });
    if (res.stop_reason === "refusal") {
      return { text: "I can't help with that one. For medical questions, a doctor or registered dietitian is the best person to ask.", pending: ctx.pending, tool_calls: calls, method: "ai" };
    }
    const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      return { text: text || "Sorry, I couldn't come up with an answer. Try rephrasing?", pending: ctx.pending, tool_calls: calls, method: "ai" };
    }
    // Send the whole assistant turn back unchanged (thinking blocks included).
    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const call of toolUses) {
      const args = call.input && typeof call.input === "object" ? (call.input as Record<string, unknown>) : {};
      calls.push({ name: call.name, args });
      let output: unknown;
      let isError = false;
      try {
        output = await runTool(ctx, call.name, args);
      } catch (e) {
        output = { error: e instanceof Error ? e.message : "Tool failed" };
        isError = true;
      }
      results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(output).slice(0, 20_000), ...(isError ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "I looked into that but ran out of steps. Could you ask in a simpler way?", pending: ctx.pending, tool_calls: calls, method: "ai" };
}

// ---------------------------------------------------------------------------
// Rules-based assistant (no AI configured, or AI unavailable)
// ---------------------------------------------------------------------------

const SLOT_WORDS = ["breakfast", "lunch", "snack", "dinner"] as const;
const CONTEXT_WORDS: [RegExp, "work" | "traveling" | "restaurant" | "grocery" | "takeout"][] = [
  [/\b(work|office)\b/, "work"],
  [/\b(travel|traveling|travelling|airport|hotel|road trip)\b/, "traveling"],
  [/\b(restaurant|eating out|dine out|dining out)\b/, "restaurant"],
  [/\b(grocery|supermarket|store)\b/, "grocery"],
  [/\b(takeout|take-out|takeaway|delivery|order in)\b/, "takeout"],
];

export async function runAssistantRules(ctx: ToolContext, message: string): Promise<AssistantReply> {
  const m = message.toLowerCase();
  const calls: AssistantReply["tool_calls"] = [];
  const reply = (text: string): AssistantReply => ({ text, pending: ctx.pending, tool_calls: calls, method: "rules" });

  const logMatch = message.match(/^\s*(?:i\s+(?:just\s+)?(?:had|ate|drank|grabbed)|log|i've had|i have had)\s+(.+)$/i);
  const wantsAlternative = /\b(instead|replace|alternative|swap|something else|what (?:should|can|could) i (?:eat|have))\b/.test(m);
  const slot = SLOT_WORDS.find((s) => m.includes(s));

  if (/\b(near ?by|near me|around here|close by|in the area)\b/.test(m)) {
    return reply("For real places near you, open Explore → “Find food near me”. Share your location or type an address, and you'll see nearby restaurants, delis and grocery stores with options sized to what's left of your day. You choose whether to use one. If you tell me where you'll eat (restaurant, takeout, grocery store), I can also suggest what to look for.");
  }

  if (logMatch && !wantsAlternative) {
    const description = logMatch[1].replace(/\s+(?:for|at)\s+(breakfast|lunch|dinner|a snack)\b.*$/i, "").trim();
    calls.push({ name: "propose_log_food", args: { description } });
    const out = (await runTool(ctx, "propose_log_food", { date: null, description, replaces_meal_id: null })) as { error?: string; proposed?: boolean };
    if (out.error) return reply(`I couldn't estimate all of that. Open “Log unplanned meal” on Today to enter the values, or describe it in more detail (for example “2 slices of cheese pizza”).`);
    const day = await daySnapshot(ctx.userId, ctx.today);
    return reply(`Here's my estimate. Confirm below to log it. You've eaten ${kcalText(day.eaten.kcal)} kcal so far today. After logging, check “Adjust today's plan” if you'd like your remaining meals resized; there's no need to skip anything.`);
  }

  if (wantsAlternative || (slot && /\b(eat|have)\b/.test(m))) {
    const day = await daySnapshot(ctx.userId, ctx.today);
    const target = day.meals.find((x) => x.status === "planned" && (!slot || x.slot === slot)) ?? null;
    if (!target) return reply(slot ? `There's no planned ${slot} left today to replace.` : "Everything planned for today is already done.");
    const context = CONTEXT_WORDS.find(([re]) => re.test(m))?.[1] ?? "home";
    calls.push({ name: "suggest_replacements", args: { meal_id: target.id, context } });
    const s = (await runTool(ctx, "suggest_replacements", { date: null, meal_id: target.id, context, note: null })) as { budget: { kcal: number }; options: { option_id: string; name: string; kcal: number; protein_g: number; where: string | null }[] };
    if (!s.options.length) return reply("I couldn't find options that fit your allergies and preferences. Try Replace meal → Manual on Today.");
    const first = s.options[0];
    await runTool(ctx, "propose_replacement", { option_id: first.option_id });
    const list = s.options.slice(0, 4).map((o, i) => `${i + 1}. ${o.name}: ${kcalText(o.kcal)} kcal, ${o.protein_g} g protein${o.where ? `. ${o.where}` : ""}`).join("\n");
    return reply(`Instead of ${target.name} (${kcalText(target.planned.kcal)} kcal), about ${kcalText(s.budget.kcal)} kcal fits the rest of your day. Some options:\n${list}\n\nI've set up the first one below; confirm to use it, or pick another from Replace meal on Today.`);
  }

  if (/\b(adjust|over|too much|went over|ate more|balance)\b/.test(m)) {
    calls.push({ name: "suggest_adjustment", args: {} });
    const a = (await runTool(ctx, "suggest_adjustment", { date: null })) as { status: string; meals: { meal_id: string }[]; messages: string[] };
    if (a.status === "adjust") {
      await runTool(ctx, "propose_adjustment", { date: null, meal_ids: a.meals.map((x) => x.meal_id) });
      return reply(`${a.messages.join(" ")}\n\nConfirm below to apply it, or open “Adjust today's plan” on Today to pick meals one by one.`);
    }
    return reply(a.messages.join(" "));
  }

  if (/\b(week|adherence|how (?:am i|did i|have i) (?:doing|done)|progress)\b/.test(m)) {
    calls.push({ name: "get_week", args: {} });
    const w = await weekSnapshot(ctx.userId, ctx.today);
    const logged = w.days.filter((d) => !d.future && d.eaten_kcal > 0);
    const avg = logged.length ? logged.reduce((a, d) => a + d.eaten_kcal, 0) / logged.length : 0;
    return reply(w.meals_planned_so_far
      ? `This week you've eaten ${w.meals_eaten} of ${w.meals_planned_so_far} planned meals so far (${Math.round((w.meals_eaten / w.meals_planned_so_far) * 100)}%), with ${w.meals_replaced} replaced and ${w.unplanned_items} unplanned items.${logged.length ? ` On days you logged you averaged ${kcalText(avg)} kcal.` : ""} Consistency matters more than any single day.`
      : "There's nothing planned this week yet. Create or import a plan to get started.");
  }

  if (/\b(protein)\b/.test(m)) {
    calls.push({ name: "get_day", args: {} });
    const d = await daySnapshot(ctx.userId, ctx.today);
    const plannedLeft = d.meals.filter((x) => x.status === "planned").reduce((a, x) => a + x.planned.protein_g, 0);
    return reply(d.protein_to_minimum_g > 0
      ? `You've had ${d.eaten.protein_g} g of protein today. About ${d.protein_to_minimum_g} g more reaches your ${d.targets.protein_min_g} g minimum, and your remaining planned meals have ${plannedLeft} g.`
      : `Yes: ${d.eaten.protein_g} g today, at or above your ${d.targets.protein_min_g} g minimum.`);
  }

  if (/\b(calorie|calories|kcal|left|remaining)\b/.test(m) || /\bnext\b/.test(m)) {
    calls.push({ name: "get_day", args: {} });
    const d = await daySnapshot(ctx.userId, ctx.today);
    const next = d.meals.find((x) => x.status === "planned");
    const head = d.over_kcal > 0
      ? `You're ${kcalText(d.over_kcal)} kcal over today's ${kcalText(d.targets.calories_kcal)} kcal target. That's okay; no need to compensate.`
      : `You have ${kcalText(d.remaining_kcal)} kcal left of ${kcalText(d.targets.calories_kcal)} today (${kcalText(d.eaten.kcal)} eaten).`;
    return reply(`${head}${next ? ` Next up: ${next.name} (${kcalText(next.planned.kcal)} kcal, ${next.planned.protein_g} g protein).` : " Everything planned is done."}`);
  }

  return reply(
    "I can help with your day and your plan. Try:\n• “How many calories do I have left?”\n• “I had two slices of pepperoni pizza for lunch”\n• “What should I eat for dinner instead? I'm at a restaurant”\n• “I went over at lunch, adjust my day”\n• “How did I do this week?”" +
      (env.anthropicApiKey ? "" : "\n\n(Full conversational answers need a Claude API key on the server; these quick answers use your data directly.)"),
  );
}
