import { route } from "@/lib/api";
import { addSamplePlan } from "@/lib/services/onboarding";

export const POST = route(async ({ user }) => ({ id: await addSamplePlan(user.id) }));
