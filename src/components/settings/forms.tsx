"use client";
import { ChipsInput } from "@/components/ui/chips";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { displayToKg, kgToDisplay, weightUnit } from "@/lib/client/format";
import { ALLERGENS, ALLERGEN_IDS, type AllergenId } from "@/lib/nutrition/allergens";
import { ACTIVITY_LABEL, MAX_HEIGHT_CM, MIN_HEIGHT_CM, type ActivityLevel } from "@/lib/nutrition/safety";
import { cn } from "@/lib/utils";

export interface ProfileForm {
  display_name: string;
  timezone: string;
  unit_system: "us" | "metric";
  sex: "female" | "male" | "other" | "unspecified" | "";
  birth_year: string;
  height: string; // cm or inches by unit system
  starting_weight: string;
  current_weight: string;
  goal_weight: string;
  primary_goal: "weight_loss" | "maintenance" | "muscle_gain" | "general_health";
  theme: "system" | "light" | "dark";
  activity_level: ActivityLevel | "";
}

export interface TargetsForm { calories_kcal: string; protein_min_g: string; protein_max_g: string }

export interface PreferencesForm {
  preferred_cuisines: string[];
  liked_foods: string[];
  disliked_cuisines: string[];
  must_have_foods: string[];
  excluded_ingredients: string[];
  allergens: AllergenId[];
  cooking_methods: string[];
  avoid_cooking_methods: string[];
  egg_styles: string[];
  dietary_notes: string;
  meal_times: Record<"breakfast" | "lunch" | "snack" | "dinner", string>;
}

const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function profilePayload(p: ProfileForm) {
  const h = n(p.height);
  const w = (s: string) => {
    const v = n(s);
    return v == null ? null : Math.round(displayToKg(v, p.unit_system) * 100) / 100;
  };
  return {
    profile: {
      display_name: p.display_name.trim() || null,
      timezone: p.timezone,
      unit_system: p.unit_system,
      sex: p.sex || null,
      birth_year: n(p.birth_year),
      height_cm: h == null ? null : Math.round((p.unit_system === "us" ? h * 2.54 : h) * 10) / 10,
      starting_weight_kg: w(p.starting_weight) ?? w(p.current_weight),
      goal_weight_kg: w(p.goal_weight),
      primary_goal: p.primary_goal,
      theme: p.theme,
      activity_level: p.activity_level || null,
    },
    current_weight_kg: w(p.current_weight),
  };
}

export function targetsPayload(t: TargetsForm) {
  return { calories_kcal: Math.round(n(t.calories_kcal) ?? 0), protein_min_g: Math.round(n(t.protein_min_g) ?? 0), protein_max_g: Math.round(n(t.protein_max_g) ?? 0) };
}

export function preferencesPayload(p: PreferencesForm) {
  return { ...p, dietary_notes: p.dietary_notes.trim() || null };
}

export function profileToForm(
  profile: { display_name: string | null; timezone: string; unit_system: "us" | "metric"; sex: ProfileForm["sex"] | null; birth_year: number | null; height_cm: number | null; starting_weight_kg: number | null; goal_weight_kg: number | null; primary_goal: ProfileForm["primary_goal"]; theme: ProfileForm["theme"]; activity_level?: ActivityLevel | null } | null,
  currentKg: number | null,
): ProfileForm {
  const unit = profile?.unit_system ?? (typeof navigator !== "undefined" && /^en-US/.test(navigator.language) ? "us" : "metric");
  const s = (v: number | null | undefined) => (v == null ? "" : String(v));
  return {
    display_name: profile?.display_name ?? "",
    timezone: profile?.timezone && profile.timezone !== "UTC" ? profile.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    unit_system: unit,
    sex: profile?.sex ?? "",
    birth_year: s(profile?.birth_year),
    height: profile?.height_cm ? s(Math.round((unit === "us" ? profile.height_cm / 2.54 : profile.height_cm) * 10) / 10) : "",
    starting_weight: s(kgToDisplay(profile?.starting_weight_kg, unit)),
    current_weight: s(kgToDisplay(currentKg, unit)),
    goal_weight: s(kgToDisplay(profile?.goal_weight_kg, unit)),
    primary_goal: profile?.primary_goal ?? "weight_loss",
    theme: profile?.theme ?? "system",
    activity_level: profile?.activity_level ?? "",
  };
}

const TIMEZONES = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];

export function ProfileFields({ value: p, onChange, showCurrent = true }: { value: ProfileForm; onChange: (p: ProfileForm) => void; showCurrent?: boolean }) {
  const set = (patch: Partial<ProfileForm>) => onChange({ ...p, ...patch });
  const wu = weightUnit(p.unit_system);
  const switchUnits = (u: "us" | "metric") => {
    if (u === p.unit_system) return;
    const conv = (s: string) => {
      const v = n(s);
      if (v == null) return s;
      return String(Math.round(kgToDisplay(displayToKg(v, p.unit_system), u)! * 10) / 10);
    };
    const h = n(p.height);
    set({
      unit_system: u,
      starting_weight: conv(p.starting_weight),
      current_weight: conv(p.current_weight),
      goal_weight: conv(p.goal_weight),
      height: h == null ? p.height : String(Math.round((u === "us" ? h / 2.54 : h * 2.54) * 10) / 10),
    });
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><Input value={p.display_name} onChange={(e) => set({ display_name: e.target.value })} autoComplete="given-name" /></Field>
      <Field label="Units">
        <Select value={p.unit_system} onChange={(e) => switchUnits(e.target.value as "us" | "metric")}>
          <option value="us">US (lb, in)</option>
          <option value="metric">Metric (kg, cm)</option>
        </Select>
      </Field>
      <Field label="Main goal">
        <Select value={p.primary_goal} onChange={(e) => set({ primary_goal: e.target.value as ProfileForm["primary_goal"] })}>
          <option value="weight_loss">Sustainable weight loss</option>
          <option value="maintenance">Maintain my weight</option>
          <option value="muscle_gain">Build muscle</option>
          <option value="general_health">Eat healthier</option>
        </Select>
      </Field>
      <Field label="Time zone" hint="Your days start and end in this time zone.">
        <Select value={p.timezone} onChange={(e) => set({ timezone: e.target.value })}>
          {(TIMEZONES.includes(p.timezone) ? TIMEZONES : [p.timezone, ...TIMEZONES]).map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>)}
        </Select>
      </Field>
      {showCurrent && <Field label={`Current weight (${wu})`}><Input inputMode="decimal" value={p.current_weight} onChange={(e) => set({ current_weight: e.target.value })} /></Field>}
      <Field label={`Starting weight (${wu})`} hint={showCurrent ? "Leave empty to use your current weight." : undefined}><Input inputMode="decimal" value={p.starting_weight} onChange={(e) => set({ starting_weight: e.target.value })} /></Field>
      <Field label={`Goal weight (${wu})`}><Input inputMode="decimal" value={p.goal_weight} onChange={(e) => set({ goal_weight: e.target.value })} /></Field>
      <Field
        label={`Height (${p.unit_system === "us" ? "in" : "cm"})`}
        hint={p.unit_system === "us" ? "In inches: 5 ft 11 in = 71. Used to suggest targets." : "Used to suggest targets."}
        error={heightError(p)}
      ><Input inputMode="decimal" value={p.height} onChange={(e) => set({ height: e.target.value })} /></Field>
      <Field label="Sex" hint="Used to suggest targets.">
        <Select value={p.sex} onChange={(e) => set({ sex: e.target.value as ProfileForm["sex"] })}>
          <option value="">Prefer not to say</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
          <option value="other">Other</option>
        </Select>
      </Field>
      <Field label="Birth year" hint="You must be 18 or older."><Input inputMode="numeric" value={p.birth_year} onChange={(e) => set({ birth_year: e.target.value })} /></Field>
      <Field label="Activity level" className="sm:col-span-2">
        <Select value={p.activity_level} onChange={(e) => set({ activity_level: e.target.value as ProfileForm["activity_level"] })}>
          <option value="">Choose…</option>
          {(Object.keys(ACTIVITY_LABEL) as ActivityLevel[]).map((a) => <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>)}
        </Select>
      </Field>
      <Field label="Appearance">
        <Select value={p.theme} onChange={(e) => set({ theme: e.target.value as ProfileForm["theme"] })}>
          <option value="system">Match my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </Field>
    </div>
  );
}

export function validateTargets(t: TargetsForm): string | null {
  const c = n(t.calories_kcal);
  const lo = n(t.protein_min_g);
  const hi = n(t.protein_max_g);
  if (c == null || c < 800) return "Daily calories must be at least 800 kcal.";
  if (c > 6000) return "Daily calories must be 6,000 kcal or less.";
  if (lo == null || hi == null || lo < 0) return "Enter a protein range.";
  if (hi < lo) return "Maximum protein must be at least the minimum.";
  return null;
}

export function TargetsFields({ value: t, onChange }: { value: TargetsForm; onChange: (t: TargetsForm) => void }) {
  const set = (patch: Partial<TargetsForm>) => onChange({ ...t, ...patch });
  const error = validateTargets(t);
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Daily calories (kcal)"><Input inputMode="numeric" value={t.calories_kcal} onChange={(e) => set({ calories_kcal: e.target.value })} /></Field>
        <Field label="Protein minimum (g)"><Input inputMode="numeric" value={t.protein_min_g} onChange={(e) => set({ protein_min_g: e.target.value })} /></Field>
        <Field label="Protein maximum (g)"><Input inputMode="numeric" value={t.protein_max_g} onChange={(e) => set({ protein_max_g: e.target.value })} /></Field>
      </div>
      {error ? <p className="text-xs text-terracotta">{error}</p> : (
        <p className="text-xs text-muted">Targets never change automatically. If you&apos;re unsure what&apos;s right for you, a doctor or registered dietitian can help.</p>
      )}
    </div>
  );
}

const CUISINES = ["Mediterranean", "Greek", "Turkish", "Italian", "Middle Eastern", "Mexican", "Japanese", "Chinese", "Thai", "Indian", "Korean", "American"];
const METHODS = ["Grilling", "Air-frying", "Oven-roasting", "Pan-searing", "Sautéing", "Steaming", "Slow cooking"];
const COMMON_EXCLUSIONS = ["Pork", "Beef", "Mushrooms", "Coriander", "Olives", "Spicy food"];

/** Allergen toggles: hard blocks, separate from dislikes. */
export function AllergenPicker({ value, onChange }: { value: AllergenId[]; onChange: (v: AllergenId[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Allergies">
      {ALLERGEN_IDS.map((id) => {
        const on = value.includes(id);
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])}
            className={cn("rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", on ? "border-terracotta bg-terracotta-soft text-terracotta" : "border-border hover:bg-surface-2")}>
            {ALLERGENS[id].label}
          </button>
        );
      })}
    </div>
  );
}

export function PreferencesFields({ value: p, onChange }: { value: PreferencesForm; onChange: (p: PreferencesForm) => void }) {
  const set = (patch: Partial<PreferencesForm>) => onChange({ ...p, ...patch });
  return (
    <div className="space-y-5">
      <Field label="Favourite cuisines"><ChipsInput label="Cuisines" value={p.preferred_cuisines} onChange={(v) => set({ preferred_cuisines: v })} suggestions={CUISINES} placeholder="Type and press Enter" /></Field>
      <Field label="Cuisines you don't like" hint="Left out of plans the app creates for you."><ChipsInput label="Disliked cuisines" tone="warn" value={p.disliked_cuisines} onChange={(v) => set({ disliked_cuisines: v })} suggestions={CUISINES} placeholder="Type and press Enter" /></Field>
      <Field label="Foods you enjoy" hint="Used to suggest replacements you'll actually want."><ChipsInput label="Liked foods" value={p.liked_foods} onChange={(v) => set({ liked_foods: v })} placeholder="e.g. Greek yogurt, grilled chicken" /></Field>
      <Field label="Must-have foods" hint="Plans the app creates for you include each of these at least once a week."><ChipsInput label="Must-have foods" value={p.must_have_foods} onChange={(v) => set({ must_have_foods: v })} placeholder="e.g. salmon, eggs, lentils" /></Field>
      <div className="space-y-2">
        <p className="text-sm font-medium">Allergies</p>
        <AllergenPicker value={p.allergens} onChange={(v) => set({ allergens: v })} />
        <p className="text-xs text-muted">Strict: anything the app suggests (replacements, generated plans, assistant ideas) never includes these, and your own meals are flagged if they do. Always check labels yourself.</p>
      </div>
      <Field label="Never suggest" hint="Foods you dislike or avoid for other reasons. Not used as an allergy warning."><ChipsInput label="Excluded ingredients" tone="warn" value={p.excluded_ingredients} onChange={(v) => set({ excluded_ingredients: v })} suggestions={COMMON_EXCLUSIONS} placeholder="e.g. oats, quinoa" /></Field>
      <Field label="Cooking methods you prefer" hint="Favoured in plans the app creates. Any method you don't list under avoid is fine too."><ChipsInput label="Cooking methods" value={p.cooking_methods} onChange={(v) => set({ cooking_methods: v })} suggestions={METHODS} /></Field>
      <Field label="Cooking methods to avoid" hint="Strict: plans the app creates never use these."><ChipsInput label="Avoid cooking methods" tone="warn" value={p.avoid_cooking_methods} onChange={(v) => set({ avoid_cooking_methods: v })} suggestions={["Deep-frying", "Boiling", "Grilling", "Microwaving"]} /></Field>
      <Field label="How you like eggs"><ChipsInput label="Egg styles" value={p.egg_styles} onChange={(v) => set({ egg_styles: v })} suggestions={["Over-easy", "Hard-boiled", "Scrambled", "Poached", "Omelette"]} /></Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["breakfast", "lunch", "snack", "dinner"] as const).map((s) => (
          <Field key={s} label={`${s[0].toUpperCase()}${s.slice(1)} time`}>
            <Input type="time" value={p.meal_times[s]} onChange={(e) => set({ meal_times: { ...p.meal_times, [s]: e.target.value } })} />
          </Field>
        ))}
      </div>
      <Field label="Anything else?" hint="Notes for future suggestions."><Textarea value={p.dietary_notes} onChange={(e) => set({ dietary_notes: e.target.value })} /></Field>
    </div>
  );
}

type PrefsLike = Partial<Omit<PreferencesForm, "dietary_notes" | "meal_times" | "allergens">> & { allergens?: string[] } & { dietary_notes?: string | null; meal_times?: Record<string, string> };

export function prefsToForm(p: PrefsLike | null | undefined): PreferencesForm {
  const mt: Record<string, string | undefined> = p?.meal_times ?? {};
  return {
    preferred_cuisines: p?.preferred_cuisines ?? [],
    liked_foods: p?.liked_foods ?? [],
    disliked_cuisines: p?.disliked_cuisines ?? [],
    must_have_foods: p?.must_have_foods ?? [],
    excluded_ingredients: p?.excluded_ingredients ?? [],
    allergens: ((p as { allergens?: string[] } | null | undefined)?.allergens ?? []).filter((x): x is AllergenId => (ALLERGEN_IDS as string[]).includes(x)),
    cooking_methods: p?.cooking_methods ?? [],
    avoid_cooking_methods: p?.avoid_cooking_methods ?? [],
    egg_styles: p?.egg_styles ?? [],
    dietary_notes: p?.dietary_notes ?? "",
    meal_times: { breakfast: mt.breakfast ?? "08:00", lunch: mt.lunch ?? "12:30", snack: mt.snack ?? "15:30", dinner: mt.dinner ?? "19:00" },
  };
}

function heightError(p: ProfileForm): string | null {
  const h = Number(p.height);
  if (!p.height.trim() || !Number.isFinite(h)) return null;
  const cm = p.unit_system === "us" ? h * 2.54 : h;
  if (cm >= MIN_HEIGHT_CM && cm <= MAX_HEIGHT_CM) return null;
  return p.unit_system === "us" ? "That looks off. Enter your height in inches (5 ft 11 in = 71)." : "That looks off. Enter your height in centimetres.";
}
