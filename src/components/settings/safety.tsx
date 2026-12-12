"use client";
import { AlertTriangle, Calculator, Info, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { displayToKg } from "@/lib/client/format";
import {
  assessTargets, suggestTargets, type BodyProfile, type HealthScreening, type TargetAssessment,
} from "@/lib/nutrition/safety";
import { cn } from "@/lib/utils";
import type { ProfileForm, TargetsForm } from "./forms";

export interface ScreeningForm extends HealthScreening {
  accept_disclaimer: boolean;
}

export function screeningToForm(s: Partial<HealthScreening & { disclaimer_accepted_at: string | null }> | null | undefined): ScreeningForm {
  return {
    pregnant_or_breastfeeding: s?.pregnant_or_breastfeeding ?? false,
    eating_disorder_history: s?.eating_disorder_history ?? false,
    diabetes: s?.diabetes ?? false,
    glucose_lowering_medication: s?.glucose_lowering_medication ?? false,
    kidney_disease: s?.kidney_disease ?? false,
    glp1_medication: s?.glp1_medication ?? false,
    medical_supervision: s?.medical_supervision ?? false,
    accept_disclaimer: Boolean(s?.disclaimer_accepted_at),
  };
}

const QUESTIONS: [keyof HealthScreening, string, string][] = [
  ["pregnant_or_breastfeeding", "I'm pregnant or breastfeeding", "The app won't plan a calorie deficit."],
  ["eating_disorder_history", "I have a history of an eating disorder", "Suggestions stay gentle and the app won't push portion cuts."],
  ["diabetes", "I have diabetes", "Changes to carbohydrate portions stay modest."],
  ["glucose_lowering_medication", "I take insulin or other glucose-lowering medication", "The app never suggests skipping or delaying meals."],
  ["kidney_disease", "I have kidney disease", "Protein suggestions follow your care team's limits."],
  ["glp1_medication", "I take a GLP-1 medication (for example semaglutide or tirzepatide)", "Protein is prioritised to protect muscle."],
  ["medical_supervision", "A doctor or dietitian is supervising my diet", "Allows targets below the usual minimums."],
];

export function ScreeningFields({ value, onChange }: { value: ScreeningForm; onChange: (v: ScreeningForm) => void }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">These answers stay private to your account. They&apos;re only used to keep targets and suggestions safe for you, and are never sent to AI or other services.</p>
      <div className="space-y-2">
        {QUESTIONS.map(([key, label, hint]) => (
          <label key={key} className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border p-3", value[key] ? "border-olive bg-olive-soft/40" : "border-border")}>
            <input type="checkbox" className="mt-1 size-4 accent-[var(--olive)]" checked={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.checked })} />
            <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
          </label>
        ))}
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--olive)]" checked={value.accept_disclaimer} onChange={(e) => onChange({ ...value, accept_disclaimer: e.target.checked })} />
        <span>I understand MyMeal Compass is a planning and tracking tool, not medical advice. I&apos;ll check with a doctor or dietitian if I have a health condition or I&apos;m unsure what&apos;s right for me.</span>
      </label>
    </div>
  );
}

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function bodyFromForm(p: ProfileForm, weightKgFallback: number | null = null): BodyProfile {
  const h = num(p.height);
  const w = num(p.current_weight) ?? num(p.starting_weight);
  return {
    sex: p.sex || null,
    birth_year: num(p.birth_year),
    height_cm: h == null ? null : p.unit_system === "us" ? h * 2.54 : h,
    weight_kg: w == null ? weightKgFallback : displayToKg(w, p.unit_system),
    activity_level: p.activity_level || null,
    goal: p.primary_goal,
  };
}

export function assessForm(t: TargetsForm, body: BodyProfile, s: HealthScreening, today: string): TargetAssessment | null {
  const c = num(t.calories_kcal);
  const lo = num(t.protein_min_g);
  const hi = num(t.protein_max_g);
  if (c == null || lo == null || hi == null) return null;
  return assessTargets({ calories_kcal: c, protein_min_g: lo, protein_max_g: hi }, body, s, today);
}

/** Suggested targets with the math shown, plus live safety checks on the chosen numbers. */
export function TargetHelper({ body, screening, today, targets, onUse, acknowledged, onAcknowledge }: {
  body: BodyProfile; screening: HealthScreening; today: string; targets: TargetsForm;
  onUse: (t: TargetsForm) => void; acknowledged: boolean; onAcknowledge: (v: boolean) => void;
}) {
  const s = suggestTargets(body, screening, today);
  const a = assessForm(targets, body, screening, today);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border p-4">
        <p className="flex items-center gap-2 text-sm font-semibold"><Calculator className="size-4 text-olive" /> Suggested for you</p>
        {s.ok ? (
          <>
            <p className="mt-1 font-display text-2xl font-semibold">{s.suggestion.calories_kcal.toLocaleString()} kcal · {s.suggestion.protein_min_g}–{s.suggestion.protein_max_g} g protein</p>
            <ul className="mt-2 space-y-0.5 text-xs text-muted">{s.suggestion.steps.map((x) => <li key={x}>{x}</li>)}</ul>
            {s.suggestion.weekly_change_kg < 0 && <p className="mt-1 text-xs text-muted">Expected pace: about {(-s.suggestion.weekly_change_kg).toFixed(1)} kg ({(-s.suggestion.weekly_change_kg * 2.2).toFixed(1)} lb) a week.</p>}
            {s.suggestion.notes.map((n) => <p key={n} className="mt-2 flex gap-1.5 text-xs"><Info className="mt-0.5 size-3.5 shrink-0 text-sea" />{n}</p>)}
            <Button size="sm" variant="outline" className="mt-3" onClick={() => onUse({ calories_kcal: String(s.suggestion.calories_kcal), protein_min_g: String(s.suggestion.protein_min_g), protein_max_g: String(s.suggestion.protein_max_g) })}>Use these numbers</Button>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">Add your {s.missing.join(", ")} to get a suggestion, or enter targets yourself.</p>
        )}
      </div>
      {a && a.issues.length > 0 && (
        <div className="space-y-2">
          {a.issues.map((i) => (
            <p key={i.code} className={cn("flex gap-2 rounded-xl p-3 text-sm", i.severity === "block" ? "bg-terracotta-soft text-terracotta" : i.severity === "warn" ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100" : "bg-surface-2 text-muted")}>
              {i.severity === "block" ? <ShieldAlert className="mt-0.5 size-4 shrink-0" /> : i.severity === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
              {i.message}
            </p>
          ))}
          {a.needs_acknowledgement && !a.blocked && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--olive)]" checked={acknowledged} onChange={(e) => onAcknowledge(e.target.checked)} />
              I&apos;ve read this and want to use these targets.
            </label>
          )}
        </div>
      )}
    </div>
  );
}

export function targetsBlocked(a: TargetAssessment | null, acknowledged: boolean) {
  if (!a) return false;
  return a.blocked || (a.needs_acknowledgement && !acknowledged);
}
