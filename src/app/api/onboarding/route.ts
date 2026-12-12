import { body, route } from "@/lib/api";
import { completeOnboarding, onboardingSchema } from "@/lib/services/onboarding";

export const POST = route(async ({ user, req }) => {
  const input = await body(req, onboardingSchema);
  await completeOnboarding(user.id, user.email, input);
  return { ok: true };
});
