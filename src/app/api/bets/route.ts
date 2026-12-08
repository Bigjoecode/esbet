import { selectionState } from "@/lib/engine";
import { LIMITS } from "@/lib/format";

interface Body {
  stake?: unknown;
  selections?: { key?: unknown; odds?: unknown }[];
}

/**
 * Validates a bet against current prices and returns a ticket.
 * Demo mode: the ticket is stored by the client, and no money moves.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  const stake = Number(body?.stake);
  const selections = Array.isArray(body?.selections) ? body.selections : [];

  if (!Number.isFinite(stake) || stake < LIMITS.minStake || stake > LIMITS.maxStake) {
    return Response.json(
      { error: `Stake must be between ${LIMITS.minStake} and ${LIMITS.maxStake}` },
      { status: 400 },
    );
  }
  if (selections.length === 0 || selections.length > LIMITS.maxSelections) {
    return Response.json(
      { error: `A bet needs between 1 and ${LIMITS.maxSelections} selections` },
      { status: 400 },
    );
  }

  const now = Date.now();
  const events = new Set<string>();
  const changes: Record<string, number | null> = {};
  const locked: { key: string; odds: number; live: boolean }[] = [];

  for (const sel of selections) {
    const key = typeof sel.key === "string" ? sel.key : "";
    const state = selectionState(key, now);
    if (!state) return Response.json({ error: "A selection no longer exists" }, { status: 400 });

    const eventId = key.split("|")[0];
    if (events.has(eventId)) {
      return Response.json({ error: "Only one selection per match is allowed" }, { status: 400 });
    }
    events.add(eventId);

    if (state.eventStatus === "finished" || state.odds === null) {
      changes[key] = null;
    } else if (state.odds !== Number(sel.odds)) {
      changes[key] = state.odds;
    } else {
      locked.push({ key, odds: state.odds, live: state.eventStatus === "live" });
    }
  }

  if (Object.keys(changes).length > 0) {
    return Response.json({ error: "Odds changed", changes }, { status: 409 });
  }

  const id = "ES" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  return Response.json({ ticket: { id, placedAt: now, stake, selections: locked } });
}
