import { connection } from "next/server";
import { settleDue } from "@/lib/server/settle";

/**
 * Settle finished bets and send result notifications. For a scheduler to call:
 * Vercel Cron (see vercel.json) or any external one. It only settles bets that are
 * already decided and rate-limits itself, so it is safe to call often. If
 * CRON_SECRET is set, the caller must send it as a bearer token (Vercel Cron does).
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Not authorised." }, { status: 401 });
  }
  const result = await settleDue();
  return Response.json({ ok: true, ran: result !== null, ...(result ?? {}) }, { headers: { "Cache-Control": "no-store" } });
}
