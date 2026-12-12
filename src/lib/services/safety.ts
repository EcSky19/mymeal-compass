import "server-only";
import { z } from "zod";
import type { Tx } from "../db/client";
import { HttpError } from "../api";
import { localToday } from "../dates";
import {
  assessTargets, EMPTY_SCREENING, suggestionPolicy, suggestTargets,
  type BodyProfile, type HealthScreening, type SuggestionPolicy, type TargetAssessment,
} from "../nutrition/safety";
import type { Targets } from "../nutrition/types";

export const screeningSchema = z.object({
  pregnant_or_breastfeeding: z.boolean(),
  eating_disorder_history: z.boolean(),
  diabetes: z.boolean(),
  glucose_lowering_medication: z.boolean(),
  kidney_disease: z.boolean(),
  glp1_medication: z.boolean(),
  medical_supervision: z.boolean(),
  accept_disclaimer: z.literal(true, { message: "Please confirm you have read the health note" }),
});
export type ScreeningInput = z.infer<typeof screeningSchema>;

export interface StoredScreening extends HealthScreening {
  disclaimer_accepted_at: string | null;
}

export async function getScreening(tx: Tx, userId: string): Promise<StoredScreening> {
  const [row] = await tx<StoredScreening[]>`
    select pregnant_or_breastfeeding, eating_disorder_history, diabetes, glucose_lowering_medication, kidney_disease,
      glp1_medication, medical_supervision, disclaimer_accepted_at::text
    from health_screening where user_id = ${userId}`;
  return row ?? { ...EMPTY_SCREENING, disclaimer_accepted_at: null };
}

export async function saveScreening(tx: Tx, userId: string, s: ScreeningInput) {
  await tx`
    insert into health_screening (user_id, pregnant_or_breastfeeding, eating_disorder_history, diabetes, glucose_lowering_medication,
      kidney_disease, glp1_medication, medical_supervision, disclaimer_accepted_at)
    values (${userId}, ${s.pregnant_or_breastfeeding}, ${s.eating_disorder_history}, ${s.diabetes}, ${s.glucose_lowering_medication},
      ${s.kidney_disease}, ${s.glp1_medication}, ${s.medical_supervision}, now())
    on conflict (user_id) do update set pregnant_or_breastfeeding = excluded.pregnant_or_breastfeeding,
      eating_disorder_history = excluded.eating_disorder_history, diabetes = excluded.diabetes,
      glucose_lowering_medication = excluded.glucose_lowering_medication, kidney_disease = excluded.kidney_disease,
      glp1_medication = excluded.glp1_medication, medical_supervision = excluded.medical_supervision,
      disclaimer_accepted_at = coalesce(health_screening.disclaimer_accepted_at, now())`;
}

export async function getBodyProfile(tx: Tx, userId: string): Promise<{ body: BodyProfile; today: string }> {
  const [p] = await tx`select sex, birth_year, height_cm, activity_level, primary_goal, timezone, starting_weight_kg from profiles where id = ${userId}`;
  const [w] = await tx`select weight_kg from weight_measurements where user_id = ${userId} order by measured_on desc, measured_at desc limit 1`;
  return {
    today: localToday(p?.timezone ?? "UTC"),
    body: {
      sex: p?.sex ?? null,
      birth_year: p?.birth_year ?? null,
      height_cm: p?.height_cm ?? null,
      weight_kg: w?.weight_kg ?? p?.starting_weight_kg ?? null,
      activity_level: p?.activity_level ?? null,
      goal: p?.primary_goal ?? "weight_loss",
    },
  };
}

export async function getPolicy(tx: Tx, userId: string): Promise<SuggestionPolicy> {
  const { body } = await getBodyProfile(tx, userId);
  return suggestionPolicy(body.sex, await getScreening(tx, userId));
}

export async function getSafetyOverview(tx: Tx, userId: string, targets: Targets) {
  const { body, today } = await getBodyProfile(tx, userId);
  const screening = await getScreening(tx, userId);
  return {
    screening,
    suggestion: suggestTargets(body, screening, today),
    assessment: assessTargets(targets, body, screening, today),
  };
}

/**
 * Server-side enforcement before saving targets: blocking issues can't be saved and
 * warnings need explicit acknowledgement.
 */
export function enforceAssessment(a: TargetAssessment, acknowledged: boolean) {
  const block = a.issues.find((i) => i.severity === "block");
  if (block) throw new HttpError(422, block.message, block.code);
  if (a.needs_acknowledgement && !acknowledged) {
    throw new HttpError(409, a.issues.filter((i) => i.severity === "warn").map((i) => i.message).join(" "), "needs_acknowledgement");
  }
}

export function assessFor(body: BodyProfile, screening: HealthScreening, targets: Targets, today: string) {
  return assessTargets(targets, body, screening, today);
}
