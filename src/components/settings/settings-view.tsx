"use client";
import { useState } from "react";
import { Download, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import { api } from "@/lib/client/api";
import {
  PreferencesFields, ProfileFields, TargetsFields, preferencesPayload, prefsToForm, profilePayload, profileToForm, targetsPayload, validateTargets,
  type PreferencesForm, type ProfileForm, type TargetsForm,
} from "./forms";
import { NotificationSettings } from "./notifications";
import { AppleHealthSettings } from "./apple-health";
import { ScreeningFields, TargetHelper, assessForm, bodyFromForm, screeningToForm, targetsBlocked, type ScreeningForm } from "./safety";

export function SettingsView() {
  const { me, refresh } = useMe();
  const [profile, setProfile] = useState<ProfileForm>(() => profileToForm(me.profile, me.latest_weight?.weight_kg ?? null));
  const [targets, setTargets] = useState<TargetsForm>({ calories_kcal: String(me.targets.calories_kcal), protein_min_g: String(me.targets.protein_min_g), protein_max_g: String(me.targets.protein_max_g) });
  const [prefs, setPrefs] = useState<PreferencesForm>(() => prefsToForm(me.preferences));
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [screening, setScreening] = useState<ScreeningForm>(() => screeningToForm(me.screening));
  const [ack, setAck] = useState(false);
  const body = bodyFromForm(profile, me.latest_weight?.weight_kg ?? null);
  const assessment = assessForm(targets, body, screening, me.today);

  async function save(section: string, fn: () => Promise<unknown>) {
    setBusy(section);
    try {
      await fn();
      await refresh();
      toast("Saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Settings</p>
        <h1 className="font-display text-3xl font-semibold">Settings &amp; profile</h1>
        <p className="text-sm text-muted">Signed in as {me.user.email ?? "you"}</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle><CardDescription>Your goal, weights and how the app looks.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <ProfileFields value={profile} onChange={setProfile} showCurrent={false} />
          <Button loading={busy === "profile"} onClick={() => save("profile", () => api("/api/profile", { method: "PUT", body: profilePayload(profile).profile }))}>Save profile</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Nutrition targets</CardTitle><CardDescription>Changes apply from today. Past days keep the targets they had.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <TargetHelper body={body} screening={screening} today={me.today} targets={targets} onUse={(t) => { setTargets(t); setAck(false); }} acknowledged={ack} onAcknowledge={setAck} />
          <TargetsFields value={targets} onChange={(t) => { setTargets(t); setAck(false); }} />
          <Button loading={busy === "targets"} disabled={!!validateTargets(targets) || targetsBlocked(assessment, ack)} onClick={() => save("targets", () => api("/api/targets", { method: "PUT", body: { targets: targetsPayload(targets), acknowledged: ack } }))}>Save targets</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Health &amp; safety</CardTitle><CardDescription>Keeps targets and suggestions safe for you. Private to your account.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <ScreeningFields value={screening} onChange={(v) => { setScreening(v); setAck(false); }} />
          <Button loading={busy === "safety"} disabled={!screening.accept_disclaimer} onClick={() => save("safety", () => api("/api/safety", { method: "PUT", body: screening }))}>Save health answers</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Food preferences</CardTitle><CardDescription>Used for plans the app creates for you, replacements and suggestions. Allergies, excluded ingredients and cooking methods to avoid are never used.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <PreferencesFields value={prefs} onChange={setPrefs} />
          <Button loading={busy === "prefs"} onClick={() => save("prefs", () => api("/api/preferences", { method: "PUT", body: preferencesPayload(prefs) }))}>Save preferences</Button>
        </CardContent>
      </Card>
      <NotificationSettings />
      <AppleHealthSettings />
      <Card>
        <CardHeader><CardTitle>Your data</CardTitle><CardDescription>Your nutrition and weight data is private to your account.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><a href="/api/account/export" download><Download /> Export my data</a></Button>
          <Button variant="outline" onClick={async () => { await api("/api/auth/logout", { body: {} }); window.location.href = "/login"; }}><LogOut /> Sign out</Button>
          <Button variant="danger" onClick={() => setDel(true)}><Trash2 /> Delete account</Button>
        </CardContent>
      </Card>
      <Sheet open={del} onOpenChange={setDel} title="Delete your account?" description="This permanently deletes your account, meal plans, logs, weights and uploaded files. It can't be undone. Export your data first if you want a copy."
        footer={<><Button variant="ghost" onClick={() => setDel(false)}>Cancel</Button><Button variant="danger" disabled={confirm !== "DELETE"} loading={busy === "delete"} onClick={async () => {
          setBusy("delete");
          try { await api("/api/account", { method: "DELETE", body: { confirm: "DELETE" } }); window.location.href = "/"; } catch (e) { toast.error((e as Error).message); setBusy(null); }
        }}>Delete everything</Button></>}>
        <Field label='Type "DELETE" to confirm'><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
      </Sheet>
    </div>
  );
}
