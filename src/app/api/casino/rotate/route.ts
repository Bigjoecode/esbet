import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { rotateSeed } from "@/lib/server/casino";

/** Rotate the player's server seed: reveal the old one so past bets can be verified. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const result = await rotateSeed(userId, body.clientSeed);
    return Response.json({ ok: true, result });
  });
