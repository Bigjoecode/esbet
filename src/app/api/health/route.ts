import { connection } from "next/server";
import { feedStatus } from "@/lib/odds";
import { adminPhoneCheck } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { emailMode } from "@/lib/server/email";
import { telegramChatCount, telegramOn } from "@/lib/server/telegram";

/** Uptime check: confirms the app can reach its database. */
export async function GET() {
  await connection();
  try {
    await query("SELECT 1");
    const telegram = telegramOn() ? { on: true, chats: await telegramChatCount() } : { on: false };
    return Response.json({ ok: true, database: "up", odds: await feedStatus(), staffNumbers: adminPhoneCheck(), email: emailMode(), telegram }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, database: "down" }, { status: 503 });
  }
}
