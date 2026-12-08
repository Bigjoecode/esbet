import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle } from "@/lib/server/auth";
import { confirmReset, requestReset } from "@/lib/server/emailauth";

/**
 * Password reset. Without `code`: email a reset code (the answer is the same whether or not
 * the account exists). With `code` and `password`: set the new password and sign in.
 */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) ?? {};
    if (body.code === undefined) {
      await requestReset(body.identifier);
      return Response.json({ ok: true });
    }
    const userId = await confirmReset(body);
    return Response.json({ account: await getAccount(userId) });
  });
