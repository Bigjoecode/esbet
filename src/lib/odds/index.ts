import "server-only";

/**
 * The one place the app gets fixtures, prices and results from.
 *
 * With ODDS_API_KEY set, events come from the real feed (./feed). Without it,
 * from the simulated engine (../engine). Event ids say which source made them
 * (feed ids start with "x-"), so a bet always settles from the source it was
 * placed on, even if the mode has changed since.
 */
import * as sim from "../engine";
import type { SelectionState, SportEvent } from "../types";
import * as feed from "./feed";

export { feedOn, feedStatus } from "./feed";

type Filter = Parameters<typeof sim.listEvents>[1];

export async function listEvents(now: number, filter: Filter = {}): Promise<SportEvent[]> {
  return feed.feedOn() ? feed.listEvents(now, filter) : sim.listEvents(now, filter);
}

/** A simulated event shown while the real feed is on: visible for old bets, closed for new ones. */
function closeSimulated(ev: SportEvent): SportEvent {
  return {
    ...ev,
    marketCount: 0,
    markets: ev.markets.map((m) => ({
      ...m,
      suspended: true,
      selections: m.selections.map((s) => ({ ...s, odds: null })),
    })),
  };
}

export async function getEvent(id: string, now: number): Promise<SportEvent | null> {
  if (feed.isFeedId(id)) return feed.getEvent(id, now);
  const ev = sim.getEvent(id, now);
  return ev && feed.feedOn() ? closeSimulated(ev) : ev;
}

export async function selectionStates(
  keys: string[],
  now: number,
): Promise<Record<string, SelectionState | null>> {
  const feedKeys = keys.filter((k) => feed.isFeedId(k));
  const out = feedKeys.length > 0 ? await feed.selectionStates(feedKeys, now) : {};
  for (const key of keys) {
    if (feed.isFeedId(key)) continue;
    const state = sim.selectionState(key, now);
    // simulated matches cannot be bet on once real odds are live, but open bets on them still settle
    out[key] = state && feed.feedOn() ? { ...state, odds: null } : state;
  }
  return out;
}
