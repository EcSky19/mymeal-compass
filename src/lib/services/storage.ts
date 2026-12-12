import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "../env";

/**
 * Uploads to a private Supabase Storage bucket under "<userId>/…". Uses the service
 * role key on the server only; files are never public. Returns the object path.
 */
export async function uploadPrivateFile(bucket: string, userId: string, filename: string, bytes: Uint8Array, contentType?: string) {
  const admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false } });
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${userId}/${Date.now()}-${safe}`;
  const { error } = await admin.storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
  if (error) {
    console.error("storage upload failed", error.message);
    return null;
  }
  return path;
}

export async function deleteUserFiles(userId: string) {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) return;
  const admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false } });
  for (const bucket of ["meal-plan-uploads", "progress-photos"]) {
    const { data } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
    if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${userId}/${f.name}`));
  }
}

/** Short-lived signed URL for a private file the user owns (path starts with their id). */
export async function signedUrl(bucket: string, userId: string, path: string, seconds = 3600) {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey || !path.startsWith(`${userId}/`)) return null;
  const admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false } });
  const { data } = await admin.storage.from(bucket).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}
