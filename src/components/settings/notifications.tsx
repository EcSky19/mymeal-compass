"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/states";
import { toast } from "@/components/ui/toast";
import { api, useApi } from "@/lib/client/api";
import type { NotificationPrefs } from "@/lib/notify/schedule";

interface Settings { prefs: NotificationPrefs; devices: number; push_available: boolean; public_key: string | null }

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function supported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function Row({ label, hint, on, onToggle, children }: { label: string; hint: string; on: boolean; onToggle: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-border p-3">
      <label className="flex flex-1 cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 accent-[var(--olive)]" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
      </label>
      {on && children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
function TimeIn({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <Input type="time" aria-label={label} className="h-9 w-28" value={value} onChange={(e) => onChange(e.target.value)} />;
}
function DaySel({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return <Select aria-label={label} className="h-9 w-auto" value={value} onChange={(e) => onChange(Number(e.target.value))}>{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</Select>;
}


export function NotificationSettings() {
  const { data, mutate } = useApi<Settings>("/api/notifications");
  const [p, setP] = useState<NotificationPrefs | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [thisDevice, setThisDevice] = useState<boolean | null>(null);
  if (data && !p) setP(data.prefs);

  useEffect(() => {
    if (!supported()) return;
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setThisDevice(Boolean(s))).catch(() => setThisDevice(false));
  }, []);

  if (!data || !p) return <Card><CardContent className="pt-6"><Skeleton className="h-40" /></CardContent></Card>;

  async function enableDevice() {
    if (!supported()) return toast.error("This browser doesn't support notifications. On iPhone, add the app to your Home Screen first (iOS 16.4 or later).");
    if (!data?.public_key) return;
    setBusy("device");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notifications were not allowed. You can change this in your browser's site settings.");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.public_key) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await mutate(await api<Settings>("/api/push/subscribe", { body: { endpoint: json.endpoint, keys: json.keys } }), { revalidate: false });
      setThisDevice(true);
      if (!p!.push) await save({ ...p!, push: true });
      toast("Notifications are on for this device.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function disableDevice() {
    setBusy("device");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      await sub?.unsubscribe();
      await mutate(await api<Settings>("/api/push/subscribe", { method: "DELETE", body: { endpoint: sub?.endpoint ?? null } }), { revalidate: false });
      setThisDevice(false);
      toast("Notifications are off for this device.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save(next = p!) {
    setBusy("save");
    try {
      const r = await api<Settings>("/api/notifications", { method: "PUT", body: next });
      await mutate(r, { revalidate: false });
      setP(r.prefs);
      toast("Reminder settings saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    try {
      await api("/api/push/test", { body: {} });
      toast("Test sent. It should arrive in a few seconds.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const set = (patch: Partial<NotificationPrefs>) => setP({ ...p, ...patch });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Gentle, optional reminders. Each one is sent at most once a day, and skipped when it no longer applies (for example, a meal you&apos;ve already logged).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!data.push_available ? (
          <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">Push notifications aren&apos;t configured on this server yet. Your choices below are saved and will be used once they are.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {thisDevice ? (
              <Button variant="outline" loading={busy === "device"} onClick={disableDevice}><BellOff /> Turn off on this device</Button>
            ) : (
              <Button loading={busy === "device"} onClick={enableDevice}><Bell /> Turn on for this device</Button>
            )}
            {data.devices > 0 && <Button variant="ghost" loading={busy === "test"} onClick={test}><Send /> Send a test</Button>}
            <span className="text-xs text-muted">{data.devices} device{data.devices === 1 ? "" : "s"} subscribed.</span>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-[var(--olive)]" checked={p.push} onChange={(e) => set({ push: e.target.checked })} /> Send reminders
        </label>
        <div className={p.push ? "space-y-2" : "pointer-events-none space-y-2 opacity-50"}>
          <div className="rounded-2xl border border-border p-3">
            <p className="text-sm font-medium">Meal reminders</p>
            <p className="text-xs text-muted">Before each meal you choose, if it&apos;s still on the plan.</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {(["breakfast", "lunch", "snack", "dinner"] as const).map((s) => (
                <label key={s} className="flex items-center gap-1.5 text-sm capitalize"><input type="checkbox" className="size-4 accent-[var(--olive)]" checked={p.meals[s]} onChange={(e) => set({ meals: { ...p.meals, [s]: e.target.checked } })} />{s}</label>
              ))}
              <Select aria-label="How early" className="h-9 w-auto" value={p.meal_lead_minutes} onChange={(e) => set({ meal_lead_minutes: Number(e.target.value) as 0 | 15 | 30 })}>
                <option value={0}>At meal time</option><option value={15}>15 min before</option><option value={30}>30 min before</option>
              </Select>
            </div>
          </div>
          <Row label="Logging check-in" hint="In the evening, only if some of today's meals aren't logged." on={p.log_reminder.on} onToggle={(on) => set({ log_reminder: { ...p.log_reminder, on } })}>
            <TimeIn label="Logging check-in time" value={p.log_reminder.time} onChange={(time) => set({ log_reminder: { ...p.log_reminder, time } })} />
          </Row>
          <Row label="Weigh-in" hint="On the days you pick, only if you haven't weighed in yet." on={p.weight.on} onToggle={(on) => set({ weight: { ...p.weight, on } })}>
            <TimeIn label="Weigh-in time" value={p.weight.time} onChange={(time) => set({ weight: { ...p.weight, time } })} />
            <div className="flex gap-1">{DAYS.map((d, i) => {
              const on = p.weight.days.includes(i + 1);
              return <button key={d} type="button" aria-pressed={on} onClick={() => set({ weight: { ...p.weight, days: on ? p.weight.days.filter((x) => x !== i + 1) : [...p.weight.days, i + 1].sort() } })} className={`size-8 rounded-full border text-xs ${on ? "border-olive bg-olive-soft text-olive-strong" : "border-border text-muted"}`}>{d[0]}</button>;
            })}</div>
          </Row>
          <Row label="Grocery shopping" hint="A weekly nudge that your list is ready." on={p.grocery.on} onToggle={(on) => set({ grocery: { ...p.grocery, on } })}>
            <DaySel label="Grocery day" value={p.grocery.day} onChange={(day) => set({ grocery: { ...p.grocery, day } })} />
            <TimeIn label="Grocery time" value={p.grocery.time} onChange={(time) => set({ grocery: { ...p.grocery, time } })} />
          </Row>
          <Row label="Weekly report" hint="When last week's summary is ready." on={p.weekly_report.on} onToggle={(on) => set({ weekly_report: { ...p.weekly_report, on } })}>
            <DaySel label="Report day" value={p.weekly_report.day} onChange={(day) => set({ weekly_report: { ...p.weekly_report, day } })} />
            <TimeIn label="Report time" value={p.weekly_report.time} onChange={(time) => set({ weekly_report: { ...p.weekly_report, time } })} />
          </Row>
          <Row label="Prep for tomorrow" hint="An evening heads-up about tomorrow's first meal." on={p.prep_tomorrow.on} onToggle={(on) => set({ prep_tomorrow: { ...p.prep_tomorrow, on } })}>
            <TimeIn label="Prep reminder time" value={p.prep_tomorrow.time} onChange={(time) => set({ prep_tomorrow: { ...p.prep_tomorrow, time } })} />
          </Row>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Quiet from"><Input type="time" className="h-9 w-28" value={p.quiet.start} onChange={(e) => set({ quiet: { ...p.quiet, start: e.target.value } })} /></Field>
            <Field label="until"><Input type="time" className="h-9 w-28" value={p.quiet.end} onChange={(e) => set({ quiet: { ...p.quiet, end: e.target.value } })} /></Field>
          </div>
        </div>
        <Button loading={busy === "save"} onClick={() => save()}>Save reminders</Button>
      </CardContent>
    </Card>
  );
}
