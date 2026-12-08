import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { sendVerification } from "@/lib/server/emailauth";

/** Send a verification code to the account's email, saving a new address first if one is given. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    await sendVerification(userId, { email: body.email, password: body.password });
    return Response.json({ account: await getAccount(userId) });
  });
