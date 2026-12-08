import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { startDeposit } from "@/lib/server/payments";

/** Start a Flutterwave deposit. Responds with the checkout link to send the customer to. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto") ?? "http";
    const link = await startDeposit(userId, body, `${proto}://${host}`);
    return Response.json({ link });
  });
