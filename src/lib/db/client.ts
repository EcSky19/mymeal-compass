import "server-only";
import postgres, { type TransactionSql } from "postgres";
import { env } from "../env";

declare global {
  var __mmcSql: postgres.Sql<any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
}

function create() {
  if (!env.databaseUrl) throw new Error("DATABASE_URL is not set. See README → Environment variables.");
  return postgres(env.databaseUrl, {
    max: process.env.NODE_ENV === "production" ? 3 : 5,
    prepare: false, // required for Supabase's transaction pooler (port 6543)
    idle_timeout: 20,
    types: {
      numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
    transform: { undefined: null },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function db(): postgres.Sql<any> {
  globalThis.__mmcSql ??= create();
  return globalThis.__mmcSql;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tx = TransactionSql<any>;

/**
 * Runs `fn` in a transaction as the given user with RLS enforced:
 * request.jwt.claims carries the user id (read by auth.uid()) and the role is
 * switched to `authenticated`, exactly as Supabase's PostgREST does.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const claims = JSON.stringify({ sub: userId, role: "authenticated" });
  return db().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  }) as Promise<T>;
}
