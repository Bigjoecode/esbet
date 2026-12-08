import { getAccount, placeBet } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";

/** Place a bet for the signed-in user. Responds 409 with the new prices if any odds moved. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const betId = await placeBet(userId, body);
    return Response.json({ betId, account: await getAccount(userId) });
  });
