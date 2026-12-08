import { connection } from "next/server";
import { cashOut, cashoutQuotes, getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";

/** What each of the signed-in user's open bets can be cashed out for right now. */
export async function GET() {
  await connection();
  return handle(async () => {
    const userId = await requireUserId();
    return Response.json({ quotes: await cashoutQuotes(userId) }, { headers: { "Cache-Control": "no-store" } });
  });
}

/** Cash a bet out. Responds 409 with the new amount if the value fell below what the user was shown. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const amount = await cashOut(userId, body.betId, body.amount);
    return Response.json({ amount, account: await getAccount(userId) });
  });
