import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { confirmDeposit } from "@/lib/server/payments";

/** Confirm a deposit after the customer returns from checkout. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const result = await confirmDeposit(userId, body);
    return Response.json({ result, account: await getAccount(userId) });
  });
