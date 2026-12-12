import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db/client";

/** Liveness and database check for Docker and uptime monitors. Reveals nothing about users. */
export async function GET() {
  await connection();
  try {
    await db()`select 1`;
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, error: "database unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
