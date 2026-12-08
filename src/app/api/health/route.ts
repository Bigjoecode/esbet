import { connection } from "next/server";
import { feedStatus } from "@/lib/odds";
import { query } from "@/lib/server/db";

/** Uptime check: confirms the app can reach its database. */
export async function GET() {
  await connection();
  try {
    await query("SELECT 1");
    return Response.json({ ok: true, database: "up", odds: await feedStatus() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, database: "down" }, { status: 503 });
  }
}
