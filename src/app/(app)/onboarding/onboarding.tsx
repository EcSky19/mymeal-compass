"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { Check, Compass, FileUp, PencilLine, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useMe } from "@/components/app/me-context";
import {
  PreferencesFields, ProfileFields, TargetsFields, preferencesPayload, prefsToForm, profilePayload, profileToForm, targetsPayload, validateTargets,
  type PreferencesForm, type ProfileForm, type TargetsForm,
} from "@/components/settings/forms";
import { PRESETS } from "@/data/presets";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

const STEPS = ["About you", "Starting point", "Targets", "Preferences", "Your meal plan"];

export function Onboarding() {
  const { me, refresh } = useMe();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<ProfileForm>(() => profileToForm(me.profile, me.latest_weight?.weight_kg ?? null));
  const [preset, setPreset] = useState<string | null>(null);
  const [targets, setTargets] = useState<TargetsForm>({ calories_kcal: "2000", protein_min_g: "80", protein_max_g: "120" });
  const [prefs, setPrefs] = useState<PreferencesForm>(() => prefsToForm(me.preferences));
  const [startWith, setStartWith] = useState<"sample" | "import" | "manual">("sample");
  const [busy, setBusy] = useState(false);
  const { mutate: globalMutate } = useSWRConfig();

  const choosePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPreset(id);
    setTargets({ calories_kcal: String(p.targets.calories_kcal), protein_min_g: String(p.targets.protein_min_g), protein_max_g: String(p.targets.protein_max_g) });
    setPrefs(prefsToForm(p.preferences));
    setStartWith(id === "mediterranean-weight-loss" ? "sample" : "import");
  };

  const canNext = step === 0 ? Boolean(profile.timezone) : step === 1 ? preset !== null : step === 2 ? !validateTargets(targets) : true;

  async function finish() {
    setBusy(true);
    try {
      const { profile: p, current_weight_kg } = profilePayload(profile);
      await api("/api/onboarding", { body: { profile: p, current_weight_kg, targets: targetsPayload(targets), preferences: preferencesPayload(prefs), start_with: startWith } });
      await globalMutate((key) => key !== "/api/me", undefined, { revalidate: false });
      await refresh();
      router.replace(startWith === "import" ? "/import" : startWith === "manual" ? "/plan" : "/today");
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
        <h1 className="mt-1 font-display text-2xl font-semibold">{["Tell us a little about you", "Pick a starting point", "Your daily targets", "Food preferences", "How do you want to start?"][step]}</h1>
        <div className="mt-6">
          {step === 0 && <ProfileFields value={profile} onChange={setProfile} />}
          {step === 1 && (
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
          {step === 2 && <TargetsFields value={targets} onChange={setTargets} />}
          {step === 3 && <PreferencesFields value={prefs} onChange={setPrefs} />}
          {step === 4 && (
            <div className="grid gap-3">
              {([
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
