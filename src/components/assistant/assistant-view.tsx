"use client";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { Check, CircleAlert, MessageSquarePlus, Send, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api, useApi } from "@/lib/client/api";
import type { DayDTO } from "@/lib/client/types";
import { cn, kcal } from "@/lib/utils";

interface Pending { id: string; date: string; summary: string; status: "pending" | "done" | "dismissed" | "failed"; error?: string | null }
interface Msg { id: string; role: "user" | "assistant"; content: string; pending: Pending[]; created_at: string }
interface Conv { conversation: { id: string; title: string | null } | null; messages: Msg[]; ai: boolean }

const PROMPTS = [
  "How many calories do I have left?",
  "I had two slices of pepperoni pizza and a small Coke for lunch",
  "What should I eat for dinner instead? I'm at a restaurant",
  "I went over at lunch. Adjust the rest of my day",
  "Am I getting enough protein today?",
  "How did I do this week?",
];

export function AssistantView() {
  const { me } = useMe();
  const { mutate: globalMutate } = useSWRConfig();
  const { data, mutate } = useApi<Conv>("/api/assistant", { revalidateOnFocus: false });
  const { data: day } = useApi<DayDTO>(`/api/day/${me.today}`);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const messages = fresh ? [] : data?.messages ?? [];

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setSending(message);
    setDraft("");
    try {
      const r = await api<Conv>("/api/assistant", { body: { conversation_id: fresh ? null : data?.conversation?.id ?? null, message } });
      setFresh(false);
      await mutate(r, { revalidate: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The assistant couldn't answer");
      setDraft(message);
    } finally {
      setSending(null);
    }
  }

  async function decide(m: Msg, p: Pending, decision: "confirm" | "dismiss") {
    setBusyAction(p.id);
    try {
      const r = await api<{ action: Pending; day: DayDTO | null }>("/api/assistant/actions", { body: { message_id: m.id, action_id: p.id, decision } });
      await mutate((c) => c && { ...c, messages: c.messages.map((x) => (x.id === m.id ? { ...x, pending: x.pending.map((y) => (y.id === p.id ? r.action : y)) } : x)) }, { revalidate: false });
      if (r.day) await globalMutate(`/api/day/${r.day.date}`, r.day, { revalidate: false });
      if (r.action.status === "done") toast("Done. Your day is updated.");
      else if (r.action.status === "failed") toast.error(r.action.error ?? "Couldn't apply that");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't apply that");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">AI Assistant</p>
          <h1 className="font-display text-3xl font-semibold">Your nutrition assistant</h1>
          <p className="text-sm text-muted">Answers from your own plan and logs. It asks before changing anything.</p>
        </div>
        {messages.length > 0 && <Button variant="ghost" size="sm" onClick={() => setFresh(true)}><MessageSquarePlus /> New chat</Button>}
      </div>

      {day && (
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-xl bg-surface-2 p-2"><p className="text-[11px] text-muted">{day.summary.over_kcal > 0 ? "Over" : "Left today"}</p><p className="font-semibold">{kcal(day.summary.over_kcal || day.summary.remaining_kcal)} kcal</p></div>
          <div className="rounded-xl bg-surface-2 p-2"><p className="text-[11px] text-muted">Protein to go</p><p className="font-semibold">{Math.round(day.summary.protein_remaining_min_g)} g</p></div>
          <div className="rounded-xl bg-surface-2 p-2"><p className="text-[11px] text-muted">Meals done</p><p className="font-semibold">{day.summary.meals_done}/{day.summary.meals_total}</p></div>
        </div>
      )}

      <Card className="flex min-h-[50vh] flex-col p-4">
        {!data ? <Skeleton className="h-40" /> : (
          <div className="flex-1 space-y-4" aria-live="polite">
            {messages.length === 0 && !sending && (
              <div className="space-y-3 py-6 text-center">
                <div className="mx-auto w-fit rounded-full bg-sea p-3 text-white dark:text-[#131512]"><Sparkles className="size-5" /></div>
                <p className="font-medium">Ask about your day, your plan or what to eat next.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {PROMPTS.map((p) => <button key={p} onClick={() => send(p)} className="rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2">{p}</button>)}
                </div>
                {!data.ai && <p className="mx-auto max-w-md text-xs text-muted">Running in quick-answer mode: it understands common questions and food descriptions using your data. Full conversations need a Claude API key on the server.</p>}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] space-y-2 rounded-2xl px-4 py-2.5 text-sm", m.role === "user" ? "bg-olive text-white dark:text-[#131512]" : "bg-surface-2")}>
                  <p className="whitespace-pre-line">{m.content}</p>
                  {m.pending.map((p) => (
                    <div key={p.id} className="rounded-xl border border-border bg-surface p-3 text-foreground">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Proposed change</p>
                      <p className="mt-0.5">{p.summary}</p>
                      {p.status === "pending" ? (
                        <div className="mt-2 flex gap-2">
                          <Button size="sm" loading={busyAction === p.id} onClick={() => decide(m, p, "confirm")}><Check /> Confirm</Button>
                          <Button size="sm" variant="ghost" disabled={busyAction === p.id} onClick={() => decide(m, p, "dismiss")}><X /> No thanks</Button>
                        </div>
                      ) : (
                        <Badge className="mt-2" variant={p.status === "done" ? "default" : p.status === "failed" ? "warn" : "muted"}>
                          {p.status === "done" ? "Applied" : p.status === "failed" ? <><CircleAlert className="size-3" /> {p.error ?? "Couldn't apply"}</> : "Dismissed"}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {sending && (
              <>
                <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl bg-olive px-4 py-2.5 text-sm text-white dark:text-[#131512]">{sending}</div></div>
                <div className="flex justify-start"><div className="flex gap-1 rounded-2xl bg-surface-2 px-4 py-3" aria-label="Assistant is typing">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${i * 150}ms` }} />)}</div></div>
              </>
            )}
            <div ref={end} />
          </div>
        )}
        <form className="mt-4 flex items-end gap-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} className="min-h-10 flex-1 resize-none" placeholder="Ask anything about your meals…" aria-label="Message the assistant"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(draft); } }} />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || Boolean(sending)}><Send /></Button>
        </form>
      </Card>
      <p className="text-center text-xs text-muted">The assistant isn&apos;t medical advice. It never suggests skipping meals or making up for food with exercise.</p>
    </div>
  );
}
