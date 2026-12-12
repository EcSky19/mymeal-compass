import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { exportUserData } from "@/lib/services/account";

export const GET = route(async ({ user }) => {
  const data = await exportUserData(user.id);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="mymeal-compass-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
