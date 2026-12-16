import { connection } from "next/server";
import { auditLog, badges, listBets, listPayments, listUsers, overview, userDetail } from "@/lib/server/admin";
import { ApiError, handle, requireAdminId } from "@/lib/server/auth";
import { getMethodSettings } from "@/lib/server/manual";
import { CUSTOMER_EVENTS, getNotifySettings, LIVE_EVENTS, STAFF_EVENTS } from "@/lib/server/notify";
import { telegramChatCount, telegramOn } from "@/lib/server/telegram";
import { casinoStats, getCasinoSettings } from "@/lib/server/casino";
import { getWhotSettings } from "@/lib/server/whot";
import { getRacingSettings, racingStats } from "@/lib/server/racing";
import { listFights, listMatches } from "@/lib/server/matches";

/** Back-office data. `view` picks the screen: overview, users, user, bets, payments, methods or log. */
export async function GET(request: Request) {
  await connection();
  return handle(async () => {
    await requireAdminId();
    const q = new URL(request.url).searchParams;
    const view = q.get("view");
    const data =
      view === "overview" ? await overview()
      : view === "users" ? await listUsers(q.get("q") ?? "")
      : view === "user" ? await userDetail(q.get("id") ?? "")
      : view === "bets" ? await listBets(q.get("status") ?? "")
      : view === "payments" ? await listPayments(q.get("kind") ?? "")
      : view === "matches" ? await listMatches()
      : view === "fights" ? await listFights()
      : view === "methods" ? await getMethodSettings()
      : view === "log" ? await auditLog()
      : view === "casino" ? { settings: await getCasinoSettings(), stats: await casinoStats(), whot: await getWhotSettings() }
      : view === "racing" ? { settings: await getRacingSettings(), stats: await racingStats() }
      : view === "badges" ? await badges()
      : view === "notifications"
        ? {
            settings: await getNotifySettings(),
            staffEvents: STAFF_EVENTS,
            customerEvents: CUSTOMER_EVENTS,
            liveEvents: LIVE_EVENTS,
            mailbox: process.env.SMTP_USER ?? null,
            telegram: { connected: telegramOn(), chats: telegramOn() ? await telegramChatCount() : 0 },
          }
      : null;
    if (data === null) throw new ApiError(400, "Unknown view.");
    return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
  });
}
