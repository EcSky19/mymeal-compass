"use client";
import { useState } from "react";
import { Copy, HeartPulse, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, useApi } from "@/lib/client/api";

interface Token { id: string; label: string; created_at: string; last_used_at: string | null }

export function AppleHealthSettings() {
  const { data, mutate } = useApi<{ tokens: Token[] }>("/api/integrations/health/tokens");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const endpoint = typeof window !== "undefined" ? `${window.location.origin}/api/integrations/health` : "/api/integrations/health";

  async function create() {
    setBusy(true);
    try {
      const r = await api<{ token: string }>("/api/integrations/health/tokens", { body: { label: "Apple Health" } });
      setCreated(r.token);
      await mutate();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    await mutate(await api<{ tokens: Token[] }>(`/api/integrations/health/tokens/${id}`, { method: "DELETE" }), { revalidate: false });
    toast("Token revoked. That Shortcut can no longer send data.");
  }
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copied."), () => toast.error("Couldn't copy"));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><HeartPulse className="size-5 text-terracotta" /> Apple Health</CardTitle>
        <CardDescription>Web apps can&apos;t read Apple Health directly. On iPhone, an Apple Shortcut can send the data you choose (weight, steps, exercise, water, sleep, body fat, waist) to MyMeal Compass with a personal token. Nothing is read without it, and you can revoke it any time.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Create a token below and copy it (it&apos;s shown only once).</li>
          <li>In the Shortcuts app, make a shortcut that uses <b>Find Health Samples</b> for the types you want, then <b>Get Contents of URL</b>: POST to the address below, header <code>Authorization: Bearer &lt;token&gt;</code>, JSON body <code>{"{ \"samples\": [ { \"type\": \"weight\", \"value\": 206.2, \"unit\": \"lb\", \"date\": \"2026-12-12\" } ] }"}</code>.</li>
          <li>Add a personal automation (for example, every morning) to run it. Types: weight, body_fat, waist, steps, exercise_minutes, water, sleep.</li>
        </ol>
        <div className="flex items-center gap-2 rounded-xl bg-surface-2 p-2 font-mono text-xs"><span className="flex-1 break-all">{endpoint}</span><Button size="icon-sm" variant="ghost" aria-label="Copy address" onClick={() => copy(endpoint)}><Copy /></Button></div>
        {created && (
          <div className="space-y-1 rounded-xl border border-olive bg-olive-soft/50 p-3">
            <p className="font-medium">Your new token (copy it now; it won&apos;t be shown again)</p>
            <div className="flex items-center gap-2 font-mono text-xs"><span className="flex-1 break-all">{created}</span><Button size="icon-sm" variant="ghost" aria-label="Copy token" onClick={() => copy(created)}><Copy /></Button></div>
          </div>
        )}
        <Button variant="outline" loading={busy} onClick={create}>Create a sync token</Button>
        {data?.tokens.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2">
                <span className="flex-1">{t.label} <span className="text-xs text-muted">· created {new Date(t.created_at).toLocaleDateString()} · {t.last_used_at ? `last used ${new Date(t.last_used_at).toLocaleString()}` : "not used yet"}</span></span>
                <Button size="icon-sm" variant="ghost" aria-label="Revoke token" onClick={() => revoke(t.id)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-xs text-muted">Android and other devices: enter steps, water, sleep and measurements in Progress → Daily check-in.</p>
      </CardContent>
    </Card>
  );
}
