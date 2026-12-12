import { rateLimit, route } from "@/lib/api";
import { sendTest } from "@/lib/services/notifications";

export const POST = route(async ({ user }) => {
  await rateLimit(user.id, "push_test", 10, 3600);
  return sendTest(user.id);
});
