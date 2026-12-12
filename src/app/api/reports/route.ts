import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { features } from "@/lib/env";
import { dateParam } from "@/lib/validators";
import { generateWeeklyReport, listReports } from "@/lib/services/progress";

export const GET = route(async ({ user }) => ({ reports: await listReports(user.id), ai: features.ai() }));

export const POST = route(async ({ user, req }) => {
  const { week } = await body(req, z.object({ week: z.string() }));
  await rateLimit(user.id, "weekly_report", features.ai() ? 20 : 60, 3600);
  return generateWeeklyReport(user.id, dateParam(week));
});
