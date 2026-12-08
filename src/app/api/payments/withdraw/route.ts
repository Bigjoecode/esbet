import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { startWithdrawal } from "@/lib/server/payments";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const id = await startWithdrawal(userId, body);
    return Response.json({ id, account: await getAccount(userId) });
  });
