import { connection } from "next/server";
import { handle, requireUserId } from "@/lib/server/auth";
import { casinoFairness, getCasinoSettings } from "@/lib/server/casino";

/** What a signed-in player needs to open the casino: the rules and their fairness state. */
export async function GET() {
  await connection();
  return handle(async () => {
    const userId = await requireUserId();
    const [settings, fairness] = await Promise.all([getCasinoSettings(), casinoFairness(userId)]);
    return Response.json({ settings, fairness }, { headers: { "Cache-Control": "no-store" } });
  });
}
