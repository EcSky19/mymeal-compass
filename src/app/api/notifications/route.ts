import { body, route } from "@/lib/api";
import { notificationPrefsSchema } from "@/lib/notify/schedule";
import { getNotificationSettings, saveNotificationPrefs } from "@/lib/services/notifications";

export const GET = route(async ({ user }) => getNotificationSettings(user.id));
export const PUT = route(async ({ user, req }) => saveNotificationPrefs(user.id, await body(req, notificationPrefsSchema)));
