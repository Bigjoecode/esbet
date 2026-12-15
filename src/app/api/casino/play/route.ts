import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { play } from "@/lib/server/casino";

/** Play one casino round. The outcome is decided on the server; the reply carries the new balance. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const result = await play(userId, { game: body.game, stake: body.stake, params: body.params });
    return Response.json({ ok: true, result });
  });
