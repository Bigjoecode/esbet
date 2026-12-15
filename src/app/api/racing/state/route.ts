import { connection } from "next/server";
import { currentUserId, handle } from "@/lib/server/auth";
import { racingState } from "@/lib/server/racing";

/** Current and upcoming races, recent results, and the signed-in player's race bets. */
export async function GET() {
  await connection();
  return handle(async () => {
    const data = await racingState(await currentUserId());
    return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
  });
}
