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
import { query } from "../server/db";
import type { SelectionState, SportEvent } from "../types";
import { VIRTUAL_LEAGUE, isVirtualId } from "../virtuals";
import * as feed from "./feed";
import * as virtual from "./virtual";

export { feedOn, feedStatus } from "./feed";

type Filter = Parameters<typeof sim.listEvents>[1];

/**
 * Matches the back office has closed for betting. Read on most requests, so the
 * list is kept in memory for a few seconds per server instance.
 */
let closedCache: { at: number; ids: Set<string> } = { at: 0, ids: new Set() };
async function closedEvents(now: number): Promise<Set<string>> {
  if (now - closedCache.at > 5000 || now < closedCache.at) {
    const rows = await query("SELECT event_id FROM closed_events");
    closedCache = { at: now, ids: new Set(rows.rows.map((r) => r.event_id as string)) };
  }
  return closedCache.ids;
}
/** Call after the back office closes or reopens a match, so this instance sees it at once. */
export const forgetClosedEvents = () => void (closedCache = { at: 0, ids: new Set() });

export async function listEvents(now: number, filter: Filter = {}): Promise<SportEvent[]> {
  const [events, shut] = await Promise.all([
    // virtual football has its own page and is never mixed into the sports lists
    filter.league === VIRTUAL_LEAGUE
      ? virtual.listEvents(now)
      : feed.feedOn()
        ? feed.listEvents(now, filter)
        : sim.listEvents(now, filter),
    closedEvents(now),
  ]);
  return shut.size === 0 ? events : events.map((ev) => (shut.has(ev.id) ? closeEvent(ev) : ev));
}

/** An event shown with every market locked: still visible, and open bets on it still settle. */
function closeEvent(ev: SportEvent): SportEvent {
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
  const shut = (await closedEvents(now)).has(id);
  if (feed.isFeedId(id) || isVirtualId(id)) {
    const ev = await (isVirtualId(id) ? virtual : feed).getEvent(id, now);
    return ev && shut ? closeEvent(ev) : ev;
  }
  const ev = sim.getEvent(id, now);
  // simulated matches cannot be bet on once real odds are live
  return ev && (shut || feed.feedOn()) ? closeEvent(ev) : ev;
}

export async function selectionStates(
  keys: string[],
  now: number,
): Promise<Record<string, SelectionState | null>> {
  const feedKeys = keys.filter((k) => feed.isFeedId(k));
  const out = feedKeys.length > 0 ? await feed.selectionStates(feedKeys, now) : {};
  const virtualKeys = keys.filter((k) => isVirtualId(k));
  if (virtualKeys.length > 0) Object.assign(out, await virtual.selectionStates(virtualKeys, now));
  const shut = await closedEvents(now);
  for (const key of keys) {
    if (!feed.isFeedId(key) && !isVirtualId(key)) {
      const state = sim.selectionState(key, now);
      // simulated matches cannot be bet on once real odds are live, but open bets on them still settle
      out[key] = state && feed.feedOn() ? { ...state, odds: null } : state;
    }
    const state = out[key];
    if (state && shut.has(key.split("|")[0])) out[key] = { ...state, odds: null };
  }
  return out;
}
