"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { Check, Compass, FileUp, PencilLine, Sparkles, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import {
  PreferencesFields, ProfileFields, TargetsFields, preferencesPayload, prefsToForm, profilePayload, profileToForm, targetsPayload, validateTargets,
  type PreferencesForm, type ProfileForm, type TargetsForm,
} from "@/components/settings/forms";
import { ScreeningFields, TargetHelper, assessForm, bodyFromForm, screeningToForm, targetsBlocked, type ScreeningForm } from "@/components/settings/safety";
import { PRESETS } from "@/data/presets";
import { ageFrom, MIN_AGE } from "@/lib/nutrition/safety";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

const STEPS = ["About you", "Health & safety", "Starting point", "Targets", "Preferences", "Your meal plan"];
const TITLES = ["Tell us a little about you", "A few health questions", "Pick a starting point", "Your daily targets", "Food preferences and allergies", "How do you want to start?"];

export function Onboarding() {
  const { me, refresh } = useMe();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<ProfileForm>(() => profileToForm(me.profile, me.latest_weight?.weight_kg ?? null));
  const [preset, setPreset] = useState<string | null>(null);
  const [targets, setTargets] = useState<TargetsForm>({ calories_kcal: "2000", protein_min_g: "80", protein_max_g: "120" });
  const [prefs, setPrefs] = useState<PreferencesForm>(() => prefsToForm(me.preferences));
  const [startWith, setStartWith] = useState<"sample" | "import" | "manual" | "generate">("generate");
  const [screening, setScreening] = useState<ScreeningForm>(() => screeningToForm(me.screening));
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const { mutate: globalMutate } = useSWRConfig();

  const choosePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPreset(id);
    setTargets({ calories_kcal: String(p.targets.calories_kcal), protein_min_g: String(p.targets.protein_min_g), protein_max_g: String(p.targets.protein_max_g) });
    setPrefs(prefsToForm(p.preferences));
    setStartWith(id === "mediterranean-weight-loss" ? "sample" : "generate");
    setAck(false);
  };

  const body = bodyFromForm(profile);
  const age = ageFrom(body.birth_year, me.today);
  const underAge = age != null && age < MIN_AGE;
  const assessment = assessForm(targets, body, screening, me.today);
  const canNext =
    step === 0 ? Boolean(profile.timezone) && Boolean(profile.birth_year) && !underAge
    : step === 1 ? screening.accept_disclaimer
    : step === 2 ? preset !== null
    : step === 3 ? !validateTargets(targets) && !targetsBlocked(assessment, ack)
    : true;

  async function finish() {
    setBusy(true);
    try {
      const { profile: p, current_weight_kg } = profilePayload(profile);
      const { accept_disclaimer, ...rest } = screening;
      await api("/api/onboarding", {
        body: {
          profile: p, current_weight_kg, targets: targetsPayload(targets), preferences: preferencesPayload(prefs), start_with: startWith,
          screening: { ...rest, accept_disclaimer }, acknowledged: ack,
        },
      });
      await globalMutate((key) => key !== "/api/me", undefined, { revalidate: false });
      await refresh();
      router.replace(startWith === "import" ? "/import" : startWith === "manual" ? "/plan" : startWith === "generate" ? "/plan/library" : "/today");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save your setup");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center gap-2 font-display text-xl font-semibold"><Compass className="size-6 text-olive" /> MyMeal Compass</div>
      <ol className="mb-6 flex gap-1.5" aria-label="Progress">
        {STEPS.map((s, i) => <li key={s} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-olive" : "bg-surface-2")} aria-current={i === step ? "step" : undefined}><span className="sr-only">{s}</span></li>)}
      </ol>
      <Card className="p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-olive">Step {step + 1} of {STEPS.length}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold">{TITLES[step]}</h1>
        <div className="mt-6">
          {step === 0 && (
            <>
              <ProfileFields value={profile} onChange={setProfile} />
              {underAge && <p className="mt-4 rounded-xl bg-terracotta-soft p-3 text-sm text-terracotta">MyMeal Compass is for adults 18 and over. Please talk to a doctor or dietitian about nutrition goals.</p>}
              {!profile.birth_year && <p className="mt-3 text-xs text-muted">Birth year is required: the app is for adults, and it&apos;s used to suggest targets.</p>}
            </>
          )}
          {step === 1 && <ScreeningFields value={screening} onChange={(v) => { setScreening(v); setAck(false); }} />}
          {step === 2 && (
            <div className="grid gap-3">
              {PRESETS.map((p) => (
                <button key={p.id} onClick={() => choosePreset(p.id)} className={cn("flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors", preset === p.id ? "border-olive bg-olive-soft/50" : "border-border hover:bg-surface-2")}>
                  <div className={cn("mt-0.5 flex size-5 items-center justify-center rounded-full border-2", preset === p.id ? "border-olive bg-olive text-white" : "border-border")}>{preset === p.id && <Check className="size-3" />}</div>
                  <div>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-muted">{p.description}</p>
                  </div>
                </button>
              ))}
              <p className="text-xs text-muted">You can change everything later in Settings.</p>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-5">
              <TargetHelper body={body} screening={screening} today={me.today} targets={targets} onUse={(t) => { setTargets(t); setAck(false); }} acknowledged={ack} onAcknowledge={setAck} />
              <TargetsFields value={targets} onChange={(t) => { setTargets(t); setAck(false); }} />
            </div>
          )}
          {step === 4 && <PreferencesFields value={prefs} onChange={setPrefs} />}
          {step === 5 && (
            <div className="grid gap-3">
              {([
                ["generate", Sparkles, "Create a plan for me", "Pick a style (Mediterranean, high-protein, vegetarian…) and get a 7-day plan sized to your targets and allergies. You review it before it's used."],
                ["import", FileUp, "Import my own plan", "Upload a PDF, Word, Excel or image of your weekly plan, or paste it. You'll review it before it's used."],
                ["sample", UtensilsCrossed, "Use the sample Mediterranean plan", "7 days, 28 Greek and Turkish-inspired meals at about 1,750 kcal and 128 g protein a day."],
                ["manual", PencilLine, "I'll add meals myself", "Start with an empty plan and log meals as you go."],
              ] as const).map(([id, Icon, title, body]) => (
                <button key={id} onClick={() => setStartWith(id)} className={cn("flex items-start gap-3 rounded-2xl border p-4 text-left", startWith === id ? "border-olive bg-olive-soft/50" : "border-border hover:bg-surface-2")}>
                  <Icon className="mt-0.5 size-5 text-olive" />
                  <div><p className="font-medium">{title}</p><p className="text-sm text-muted">{body}</p></div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-8 flex justify-between">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || busy}>Back</Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext}>Continue</Button>
          ) : (
            <Button onClick={finish} loading={busy}>Finish setup</Button>
          )}
        </div>
      </Card>
    </div>
  );
}
