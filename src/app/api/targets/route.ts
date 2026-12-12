import { z } from "zod";
import { route } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { setTargets, targetsSchema } from "@/lib/services/profile";
import { assessFor, enforceAssessment, getBodyProfile, getScreening } from "@/lib/services/safety";

const input = z.object({ targets: targetsSchema, acknowledged: z.boolean().default(false) });

export const PUT = route(async ({ user, req }) => {
  const raw = await req.json().catch(() => null);
  // Accept both { targets, acknowledged } and the older bare targets object.
  const a = input.parse(raw && typeof raw === "object" && "targets" in raw ? raw : { targets: raw });
  await withUser(user.id, async (tx) => {
    const { body: profile, today } = await getBodyProfile(tx, user.id);
    enforceAssessment(assessFor(profile, await getScreening(tx, user.id), a.targets, today), a.acknowledged);
    await setTargets(tx, user.id, a.targets);
  });
  return { ok: true };
});
