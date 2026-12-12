import "server-only";
import { withUser } from "../db/client";
import { HttpError } from "../api";
import { features } from "../env";
import { localToday } from "../dates";
import { runAssistantAI, runAssistantRules, type AssistantReply } from "../assistant/run";
import { pendingActionSchema, type PendingAction, type ToolContext } from "../assistant/tools";
import { runDayAction } from "./actions";
import { getTimezone } from "./profile";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  pending: PendingAction[];
  created_at: string;
}

function toMessage(r: Record<string, unknown>): ChatMessage {
  const pending = Array.isArray(r.pending_action) ? (r.pending_action as unknown[]).map((p) => pendingActionSchema.safeParse(p)).filter((x) => x.success).map((x) => x.data as PendingAction) : [];
  return { id: r.id as string, role: r.role as ChatMessage["role"], content: r.content as string, pending, created_at: String(r.created_at) };
}

export async function getConversation(userId: string, conversationId?: string | null) {
  return withUser(userId, async (tx) => {
    const [conv] = conversationId
      ? await tx`select id, title from ai_conversations where id = ${conversationId}`
      : await tx`select id, title from ai_conversations where user_id = ${userId} order by updated_at desc limit 1`;
    if (!conv) return { conversation: null, messages: [] as ChatMessage[] };
    const rows = await tx`
      select id, role, content, pending_action, created_at from ai_messages
      where conversation_id = ${conv.id} and role in ('user', 'assistant') order by created_at, id`;
    return { conversation: { id: conv.id as string, title: conv.title as string | null }, messages: rows.map(toMessage) };
  });
}

export async function sendMessage(userId: string, input: { conversation_id?: string | null; message: string }) {
  const message = input.message.trim().slice(0, 2000);
  if (!message) throw new HttpError(400, "Type a message");
  const { convId, history, today } = await withUser(userId, async (tx) => {
    const today = localToday(await getTimezone(tx, userId));
    let convId = input.conversation_id ?? null;
    if (convId) {
      const [c] = await tx`select id from ai_conversations where id = ${convId}`;
      if (!c) throw new HttpError(404, "Conversation not found");
    } else {
      const [c] = await tx`insert into ai_conversations (user_id, title) values (${userId}, ${message.slice(0, 80)}) returning id`;
      convId = c.id as string;
    }
    const history = await tx<{ role: "user" | "assistant"; content: string }[]>`
      select role, content from ai_messages where conversation_id = ${convId} and role in ('user', 'assistant')
      order by created_at desc, id desc limit 12`;
    await tx`insert into ai_messages (conversation_id, user_id, role, content) values (${convId}, ${userId}, 'user', ${message})`;
    return { convId: convId!, history: history.reverse(), today };
  });

  const ctx: ToolContext = { userId, today, options: new Map(), pending: [] };
  let reply: AssistantReply;
  if (features.ai()) {
    try {
      reply = await runAssistantAI(ctx, history, message);
    } catch (e) {
      console.error(e);
      ctx.pending = [];
      reply = await runAssistantRules(ctx, message);
      reply.text = `(The AI assistant isn't reachable right now, so here's a quick answer from your data.)\n\n${reply.text}`;
    }
  } else {
    reply = await runAssistantRules(ctx, message);
  }

  await withUser(userId, async (tx) => {
    await tx`
      insert into ai_messages (conversation_id, user_id, role, content, tool_calls, pending_action)
      values (${convId}, ${userId}, 'assistant', ${reply.text}, ${tx.json(reply.tool_calls as never)}, ${reply.pending.length ? tx.json(reply.pending as never) : null})`;
    await tx`update ai_conversations set updated_at = now() where id = ${convId}`;
  });
  return { ...(await getConversation(userId, convId)), method: reply.method };
}

/** Confirm or dismiss one proposed change. Each proposal is claimed once, so a double tap can't apply it twice. */
export async function decideAction(userId: string, messageId: string, actionId: string, decision: "confirm" | "dismiss") {
  const { list, p } = await withUser(userId, async (tx) => {
    const [m] = await tx`select id, pending_action from ai_messages where id = ${messageId} and role = 'assistant' for update`;
    if (!m) throw new HttpError(404, "Message not found");
    const list = toMessage({ ...m, role: "assistant", content: "", created_at: "" }).pending;
    const p = list.find((x) => x.id === actionId);
    if (!p) throw new HttpError(404, "That proposal wasn't found");
    if (p.status !== "pending") throw new HttpError(409, "That proposal was already handled", "already_decided");
    p.status = decision === "confirm" ? "done" : "dismissed";
    await tx`update ai_messages set pending_action = ${tx.json(list as never)} where id = ${messageId}`;
    return { list, p };
  });
  let day = null;
  if (decision === "confirm") {
    try {
      day = await runDayAction(userId, p.date, p.action);
    } catch (e) {
      p.status = "failed";
      p.error = e instanceof Error ? e.message : "Couldn't apply it";
      await withUser(userId, (tx) => tx`update ai_messages set pending_action = ${tx.json(list as never)} where id = ${messageId}`);
    }
  }
  return { action: p, day };
}
