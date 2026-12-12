import "server-only";
import { connection, NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSessionUser, type SessionUser } from "./auth/session";
import { EngineError } from "./nutrition/engine";
import { withUser } from "./db/client";

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code = "error") {
    super(message);
  }
}

type Handler<C> = (ctx: { user: SessionUser; req: Request; params: C }) => Promise<unknown>;

/** Wraps a route handler with auth, JSON errors and no-store caching. */
export function route<C = Record<string, string>>(handler: Handler<C>) {
  return async (req: Request, context: { params: Promise<C> }) => {
    // Outside the try: during build-time prerendering Next rejects this on purpose.
    await connection(); // per-request: never prerender or cache personal data
    try {
      const user = await getSessionUser();
      if (!user) throw new HttpError(401, "Please sign in", "unauthenticated");
      const params = context?.params ? await context.params : ({} as C);
      const result = await handler({ user, req, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  if (err instanceof EngineError) return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Some fields are invalid", code: "invalid", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "server_error" }, { status: 500 });
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "Expected a JSON body", "invalid_json");
  }
  return schema.parse(json);
}

/** Fixed-window rate limit per user and bucket, stored in Postgres. */
export async function rateLimit(userId: string, bucket: string, limit: number, windowSeconds: number) {
  const count = await withUser(userId, async (tx) => {
    const [row] = await tx<{ count: number }[]>`
      insert into rate_limits (user_id, bucket, window_start, count)
      values (${userId}, ${bucket}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}), 1)
      on conflict (user_id, bucket, window_start) do update set count = rate_limits.count + 1
      returning count`;
    return row.count;
  });
  if (count > limit) throw new HttpError(429, "Too many requests. Please wait a moment and try again.", "rate_limited");
}
