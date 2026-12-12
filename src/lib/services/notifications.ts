import "server-only";
import * as webpush from "web-push";
import { db, withUser } from "../db/client";
import { env, features } from "../env";
import { HttpError } from "../api";
import { addDays } from "../dates";
import { dueReminders, nowIn, parsePrefs, type Kind, type NotificationPrefs, type Reminder } from "../notify/schedule";
import { buildDay } from "./day";
import { generateWeeklyReport } from "./progress";

let configured = false;
function configure() {
  if (!features.push()) throw new HttpError(422, "Push notifications aren't configured on the server yet.", "needs_push");
  if (!configured) {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    configured = true;
  }
}

export async function getNotificationSettings(userId: string) {
  return withUser(userId, async (tx) => {
    const [p] = await tx`select notifications from user_preferences where user_id = ${userId}`;
    const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from push_subscriptions`;
    return { prefs: parsePrefs(p?.notifications), devices: count, push_available: features.push(), public_key: env.vapidPublicKey || null };
  });
}

export async function saveNotificationPrefs(userId: string, prefs: NotificationPrefs) {
  await withUser(userId, (tx) => tx`update user_preferences set notifications = ${tx.json(prefs as never)} where user_id = ${userId}`);
  return getNotificationSettings(userId);
}

export interface SubscriptionInput { endpoint: string; keys: { p256dh: string; auth: string } }

export async function subscribe(userId: string, s: SubscriptionInput, userAgent: string | null) {
  if (!features.push()) throw new HttpError(422, "Push notifications aren't configured on the server yet.", "needs_push");
  await withUser(userId, async (tx) => {
    // An endpoint belongs to one browser; if it was registered by another account on this device, replace it.
    await tx`delete from push_subscriptions where endpoint = ${s.endpoint}`;
    await tx`insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values (${userId}, ${s.endpoint}, ${s.keys.p256dh}, ${s.keys.auth}, ${userAgent?.slice(0, 300) ?? null})`;
  });
  return getNotificationSettings(userId);
}

export async function unsubscribe(userId: string, endpoint: string | null) {
  await withUser(userId, (tx) => (endpoint ? tx`delete from push_subscriptions where endpoint = ${endpoint}` : tx`delete from push_subscriptions`));
  return getNotificationSettings(userId);
}

async function sendToUser(userId: string, r: Reminder): Promise<number> {
  configure();
  const subs = await withUser(userId, (tx) => tx<{ id: string; endpoint: string; p256dh: string; auth: string }[]>`select id, endpoint, p256dh, auth from push_subscriptions`);
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: r.title, body: r.body, url: r.url, tag: r.kind }), { TTL: 3600, urgency: "normal" });
      sent++;
      await withUser(userId, (tx) => tx`update push_subscriptions set last_success_at = now() where id = ${s.id}`);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await withUser(userId, (tx) => tx`delete from push_subscriptions where id = ${s.id}`);
      else console.error("push failed", code);
    }
  }
  return sent;
}

export async function sendTest(userId: string) {
  const n = await sendToUser(userId, { kind: "log_reminder", title: "Notifications are on", body: "This is how reminders from MyMeal Compass will look.", url: "/settings" });
  if (!n) throw new HttpError(409, "No device is subscribed yet. Turn on notifications on this device first.", "no_devices");
  return { sent: n };
}

/** What a user would get right now, from their real day. */
export async function remindersFor(userId: string, prefs: NotificationPrefs, timezone: string, at: Date) {
  const now = nowIn(timezone, at);
  return withUser(userId, async (tx) => {
    const day = await buildDay(tx, userId, now.date);
    const [mt] = await tx`select meal_times from user_preferences where user_id = ${userId}`;
    const [w] = await tx`select count(*)::int as n from weight_measurements where measured_on = ${now.date}`;
    const sent = await tx<{ kind: Kind }[]>`select kind from notification_log where local_date = ${now.date}`;
    let tomorrowFirst: string | null = null;
    if (prefs.prep_tomorrow.on) {
      const tmr = await buildDay(tx, userId, addDays(now.date, 1));
      tomorrowFirst = tmr.meals.find((m) => m.status === "planned")?.name ?? null;
    }
    const planned = day.meals.filter((m) => m.status === "planned" && m.origin !== "unplanned");
    const mealTimes = { ...(mt?.meal_times ?? {}) } as Record<string, string>;
    for (const m of planned) if (m.scheduled_time) mealTimes[m.slot] = m.scheduled_time;
    const pastSlots = planned.filter((m) => {
      const t = mealTimes[m.slot];
      return t && Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) < now.minutes;
    });
    return {
      now,
      reminders: dueReminders(prefs, now, {
        meal_times: mealTimes,
        pending: planned.map((m) => ({ slot: m.slot, name: m.name })),
        unlogged_count: pastSlots.length,
        weighed_today: (w?.n ?? 0) > 0,
        tomorrow_first_meal: tomorrowFirst,
        already_sent: new Set(sent.map((s) => s.kind)),
      }),
    };
  });
}

/**
 * Scheduled job (every 15 minutes): send due reminders. Each reminder is recorded in
 * notification_log first, so it is sent at most once per user, kind and local day.
 */
export async function runNotifications(at = new Date()) {
  if (!features.push()) return { users: 0, sent: 0, skipped: "push not configured" };
  const users = await db()<{ user_id: string; notifications: unknown; timezone: string }[]>`
    select distinct s.user_id, p.notifications, pr.timezone
    from push_subscriptions s join user_preferences p on p.user_id = s.user_id join profiles pr on pr.id = s.user_id
    where (p.notifications->>'push')::boolean is true`;
  let sent = 0;
  for (const u of users) {
    try {
      const prefs = parsePrefs(u.notifications);
      const { now, reminders } = await remindersFor(u.user_id, prefs, u.timezone, at);
      for (const r of reminders) {
        const claimed = await withUser(u.user_id, (tx) => tx`
          insert into notification_log (user_id, kind, local_date) values (${u.user_id}, ${r.kind}, ${now.date})
          on conflict do nothing returning kind`);
        if (!claimed.length) continue;
        if (r.kind === "weekly_report") await generateWeeklyReport(u.user_id, addDays(now.date, -7)).catch((e) => console.error(e));
        sent += await sendToUser(u.user_id, r);
      }
    } catch (e) {
      console.error("notification run failed for a user", e);
    }
  }
  return { users: users.length, sent };
}

/** Weekly job: prepare last week's report for everyone who logged food (no notification). */
export async function runWeeklyReports(at = new Date()) {
  const users = await db()<{ user_id: string; timezone: string }[]>`
    select distinct l.user_id, pr.timezone from consumption_logs l join profiles pr on pr.id = l.user_id
    where l.log_date >= (current_date - 10) and l.voided_at is null`;
  let made = 0;
  for (const u of users) {
    const today = nowIn(u.timezone, at).date;
    try {
      await generateWeeklyReport(u.user_id, addDays(today, -7));
      made++;
    } catch (e) {
      console.error("weekly report failed for a user", e);
    }
  }
  return { users: users.length, reports: made };
}
