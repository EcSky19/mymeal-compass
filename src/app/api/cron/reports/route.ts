import { connection, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { runWeeklyReports } from "@/lib/services/notifications";
import { cronAuthorized } from "../auth";

export async function GET(req: Request) {
  await connection();
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await runWeeklyReports(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
