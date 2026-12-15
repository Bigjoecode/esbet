import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { placeRaceBet } from "@/lib/server/racing";

/** Back a runner to win the given race, at the fixed odds shown. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const result = await placeRaceBet(userId, { race: body.race, runner: body.runner, stake: body.stake });
    return Response.json({ ok: true, result });
  });
