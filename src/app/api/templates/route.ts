import { route } from "@/lib/api";
import { listTemplates } from "@/lib/services/templates";

export const GET = route(async ({ user }) => listTemplates(user.id));
