import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db, withUser } from "../db/client";
import { HttpError } from "../api";
import { localToday } from "../dates";
import { normalizeSamples, type Sample } from "../health/samples";
import { getTimezone } from "./profile";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createHealthToken(userId: string, label: string) {
  const token = `mmc_${randomBytes(24).toString("base64url")}`;
  await withUser(userId, async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from health_sync_tokens where revoked_at is null`;
    if (n >= 5) throw new HttpError(409, "You already have 5 active tokens. Revoke one first.", "too_many");
    await tx`insert into health_sync_tokens (user_id, token_hash, label) values (${userId}, ${hash(token)}, ${label.trim().slice(0, 60) || "Apple Health"})`;
  });
  return { token }; // shown once; only the hash is stored
}

export async function listHealthTokens(userId: string) {
  return withUser(userId, (tx) => tx`
    select id, label, created_at, last_used_at from health_sync_tokens where revoked_at is null order by created_at desc`);
}

export async function revokeHealthToken(userId: string, id: string) {
  await withUser(userId, (tx) => tx`update health_sync_tokens set revoked_at = now() where id = ${id} and revoked_at is null`);
  return listHealthTokens(userId);
}

/** Resolve a bearer token to its user. Constant work per request; only hashes are compared. */
export async function userForToken(token: string): Promise<string> {
  if (!/^mmc_[A-Za-z0-9_-]{20,80}$/.test(token)) throw new HttpError(401, "Invalid token", "invalid_token");
  const [row] = await db()`update health_sync_tokens set last_used_at = now() where token_hash = ${hash(token)} and revoked_at is null returning user_id`;
  if (!row) throw new HttpError(401, "Invalid or revoked token", "invalid_token");
  return row.user_id as string;
}

/** Apply samples from Apple Health. Daily totals replace that day's value; weights are de-duplicated. */
export async function ingestHealth(userId: string, samples: Sample[]) {
  return withUser(userId, async (tx) => {
    const tz = await getTimezone(tx, userId);
    const today = localToday(tz);
    const { ok, rejected } = normalizeSamples(samples, tz, today);
    const counts: Record<string, number> = {};
    const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
    for (const s of ok) {
      if (s.type === "weight") {
        const ext = s.id ?? `${s.date}:${s.value}`;
        const r = await tx`
          insert into weight_measurements (user_id, measured_on, timezone, weight_kg, source, external_id)
          values (${userId}, ${s.date}, ${tz}, ${s.value}, 'apple_health', ${ext})
          on conflict (user_id, external_id) where external_id is not null do nothing returning id`;
        if (r.length) bump("weight");
      } else if (s.type === "body_fat" || s.type === "waist") {
        const col = s.type === "waist" ? "waist_cm" : "body_fat_pct";
        await tx`
          insert into body_measurements (user_id, measured_on, ${tx(col)}, source) values (${userId}, ${s.date}, ${s.value}, 'apple_health')
          on conflict (user_id, measured_on) do update set ${tx(col)} = excluded.${tx(col)}`;
        bump(s.type);
      } else {
        const col = s.type === "water" ? "water_ml" : s.type === "sleep" ? "sleep_hours" : s.type;
        await tx`
          insert into activity_logs (user_id, log_date, ${tx(col)}, source) values (${userId}, ${s.date}, ${s.value}, 'apple_health')
          on conflict (user_id, log_date) do update set ${tx(col)} = excluded.${tx(col)}`;
        bump(s.type);
      }
    }
    return { saved: counts, rejected };
  });
}
