import { connection, NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/api";
import { withUser } from "@/lib/db/client";
import { payloadSchema } from "@/lib/health/samples";
import { ingestHealth, userForToken } from "@/lib/services/health-sync";

/**
 * Apple Health sync endpoint for an iOS Shortcut. Authenticated with a personal token
 * (Authorization: Bearer mmc_…), not a browser session.
 */
export async function POST(req: Request) {
  await connection();
  try {
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const userId = await userForToken(token);
    const count = await withUser(userId, async (tx) => {
      const [row] = await tx<{ count: number }[]>`
        insert into rate_limits (user_id, bucket, window_start, count)
        values (${userId}, 'health_sync', date_trunc('hour', now()), 1)
        on conflict (user_id, bucket, window_start) do update set count = rate_limits.count + 1 returning count`;
      return row.count;
    });
    if (count > 60) throw new HttpError(429, "Too many syncs this hour", "rate_limited");
    let json: unknown;
    try { json = await req.json(); } catch { throw new HttpError(400, "Expected a JSON body"); }
    const { samples } = payloadSchema.parse(json);
    return NextResponse.json(await ingestHealth(userId, samples), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
