import { depositDemo, getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    await depositDemo(userId, body.amount);
    return Response.json({ account: await getAccount(userId) });
  });
