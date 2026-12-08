import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { lookupAccount } from "@/lib/server/payments";

/** Look up the name on a bank account so the customer can confirm it before withdrawing. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const { accountName } = await lookupAccount(body);
    return Response.json({ accountName });
  });
