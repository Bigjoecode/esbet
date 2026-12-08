import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { confirmEmail } from "@/lib/server/emailauth";

/** Confirm the signed-in user's email address with the code that was emailed to it. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    await confirmEmail(userId, body.code);
    return Response.json({ account: await getAccount(userId) });
  });
