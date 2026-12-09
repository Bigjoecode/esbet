import { connection } from "next/server";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { pushPublicKey, subscribe, unsubscribe } from "@/lib/server/push";

/** The key a browser needs to subscribe to this site's notifications. */
export async function GET() {
  await connection();
  return handle(async () => Response.json({ publicKey: await pushPublicKey() }, { headers: { "Cache-Control": "no-store" } }));
}

/** Register this browser for the signed-in user's bet notifications. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    await subscribe(userId, body.subscription);
    return Response.json({ ok: true });
  });

export const DELETE = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = (await request.json().catch(() => ({}))) ?? {};
    await unsubscribe(userId, body.endpoint);
    return Response.json({ ok: true });
  });
