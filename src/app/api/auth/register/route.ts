import { getAccount } from "@/lib/server/account";
import { assertSameOrigin, handle, register } from "@/lib/server/auth";
import { sendVerification } from "@/lib/server/emailauth";

export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) ?? {};
    const userId = await register(body);
    // the account exists either way; a code can be requested again from the wallet
    await sendVerification(userId).catch((err) => console.error("Verification email not sent:", err?.message));
    return Response.json({ account: await getAccount(userId) });
  });
