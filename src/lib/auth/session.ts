import "server-only";
import { cookies } from "next/headers";
import { assertDevAuthAllowed, env } from "../env";
import { supabaseServer } from "../supabase/server";

export const DEV_COOKIE = "mmc_dev_user";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionUser {
  id: string;
  email: string | null;
}

/** Returns the signed-in user, verified with Supabase Auth (or the dev cookie locally). */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (env.authMode === "dev") {
    const store = await cookies();
    assertDevAuthAllowed();
    const raw = store.get(DEV_COOKIE)?.value;
    if (!raw) return null;
    const [id, ...email] = raw.split("|");
    return UUID_RE.test(id) ? { id, email: email.join("|") || null } : null;
  }
  const supabase = await supabaseServer();
  // getUser() validates the JWT with Supabase Auth; never trust getSession() on the server.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}
