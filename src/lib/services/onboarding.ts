import "server-only";
import { z } from "zod";
import samplePlan from "@/data/sample-mediterranean-plan.json";
import { withUser } from "../db/client";
import { localToday } from "../dates";
import { extractedPlanSchema } from "../import/schema";
import { addWeight, ensureProfile, preferencesSchema, profileSchema, setTargets, targetsSchema, updatePreferences, updateProfile } from "./profile";
import { createTemplateFromPlan } from "./templates";
import { assessFor, enforceAssessment, saveScreening, screeningSchema } from "./safety";
import type { BodyProfile } from "../nutrition/safety";

export const onboardingSchema = z.object({
  profile: profileSchema,
  current_weight_kg: z.number().min(20).max(500).nullable(),
  targets: targetsSchema,
  preferences: preferencesSchema,
  start_with: z.enum(["sample", "import", "manual", "generate"]),
  screening: screeningSchema,
  acknowledged: z.boolean().default(false),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const SAMPLE_PLAN = extractedPlanSchema.parse(samplePlan);

export async function completeOnboarding(userId: string, email: string | null, input: OnboardingInput) {
  return withUser(userId, async (tx) => {
    await ensureProfile(tx, userId, email);
    const today = localToday(input.profile.timezone);
    const body: BodyProfile = {
      sex: input.profile.sex, birth_year: input.profile.birth_year, height_cm: input.profile.height_cm,
      weight_kg: input.current_weight_kg ?? input.profile.starting_weight_kg, activity_level: input.profile.activity_level ?? null, goal: input.profile.primary_goal,
    };
    enforceAssessment(assessFor(body, input.screening, input.targets, today), input.acknowledged);
    await updateProfile(tx, userId, input.profile);
    await updatePreferences(tx, userId, input.preferences);
    await saveScreening(tx, userId, input.screening);
    await setTargets(tx, userId, input.targets);
    if (input.current_weight_kg) await addWeight(tx, userId, input.current_weight_kg, today, null);
    if (input.start_with === "sample") {
      const [existing] = await tx`select id from meal_plan_templates where user_id = ${userId} and name = ${SAMPLE_PLAN.name} and status <> 'archived'`;
      if (!existing) {
        const plan = applyMealTimes(SAMPLE_PLAN, input.preferences.meal_times);
        await createTemplateFromPlan(tx, userId, plan, { activate: true, status: "approved" });
      }
    }
    await tx`update profiles set onboarding_completed_at = coalesce(onboarding_completed_at, now()) where id = ${userId}`;
  });
}

function applyMealTimes(plan: typeof SAMPLE_PLAN, times: Record<string, string>) {
  return { ...plan, meals: plan.meals.map((m) => ({ ...m, scheduled_time: times[m.slot] ?? m.scheduled_time })) };
}

export async function addSamplePlan(userId: string) {
  return withUser(userId, (tx) => createTemplateFromPlan(tx, userId, SAMPLE_PLAN, { activate: false, status: "approved" }));
}
