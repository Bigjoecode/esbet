import { connection } from "next/server";
import { assertSameOrigin, handle, requireUserId } from "@/lib/server/auth";
import { activeGame, getWhotSettings, move, startGame, type WhotAction } from "@/lib/server/whot";
import type { Shape } from "@/lib/whot-rules";

/** The player's Whot rules and their game in progress, if any. */
export async function GET() {
  await connection();
  return handle(async () => {
    const userId = await requireUserId();
    const [settings, game] = await Promise.all([getWhotSettings(), activeGame(userId)]);
    return Response.json({ settings, game }, { headers: { "Cache-Control": "no-store" } });
  });
}

/** Start a game, make a move, or resign. The outcome is decided on the server. */
export const POST = (request: Request) =>
  handle(async () => {
    assertSameOrigin(request);
    const userId = await requireUserId();
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;

    if (body.action === "start") {
      return Response.json({ ok: true, game: await startGame(userId, body.stake) });
    }
    let action: WhotAction;
    if (body.action === "play") action = { kind: "play", card: Number(body.card), call: body.call as Shape | undefined };
    else if (body.action === "draw") action = { kind: "draw" };
    else if (body.action === "resign") action = { kind: "resign" };
    else return Response.json({ ok: false, error: "Unknown action." }, { status: 400 });

    return Response.json({ ok: true, game: await move(userId, body.gameId, action) });
  });
