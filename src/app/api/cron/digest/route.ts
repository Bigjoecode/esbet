import { connection } from "next/server";
import { sendDailyDigest } from "@/lib/server/digest";

/**
 * Send the daily "top matches" email. For a scheduler to call once a day. It sends at most
 * once per calendar day however often it is called, so a daily cron is enough and extra
 * calls are harmless. If CRON_SECRET is set, the caller must send it as a bearer token.
 * Pass ?force=1 (with the secret) to send a one-off immediately, ignoring the daily guard.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Not authorised." }, { status: 401 });
  }
  const force = new URL(request.url).searchParams.get("force") === "1";
  const result = await sendDailyDigest(force);
  return Response.json({ ok: true, ran: result !== null, ...(result ?? {}) }, { headers: { "Cache-Control": "no-store" } });
}
