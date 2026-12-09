import "server-only";

/**
 * House matches: fixtures staff create in the back office, with the odds they choose.
 * Betting is open until the start time. The match then waits for staff to enter the
 * result, which decides every bet on it. Nothing here is simulated or fetched.
 */
import { LEAGUES, isFightSport } from "../catalog";
import { CUSTOM_LEAGUE } from "../custom";
import { summarize } from "../engine";
import { query, type Row } from "../server/db";
import type { Market, SelectionResult, SelectionState, SportEvent, SportId } from "../types";

/** Settled and cancelled matches stay on the lists this long, as results. */
const RESULTS_MS = 3 * 3_600_000;

const parse = <T>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "specials";

export function eventFromRow(row: Row, now: number, full: boolean): SportEvent {
  const stored = parse<Market[]>(row.markets, []);
  const start = Number(row.start_time);
  const decided = row.status !== "open";
  const status = decided ? "finished" : now >= start ? "live" : "upcoming";
  // prices are only on offer before the start
  const markets =
    status === "upcoming"
      ? stored.map((m) => ({ ...m, suspended: false }))
      : stored.map((m) => ({ ...m, suspended: true, selections: m.selections.map((s) => ({ ...s, odds: null })) }));
  const sport = row.sport as SportId;
  // a match given the name of a league the site already lists sits in that league, with its other fixtures
  const known = LEAGUES.find((l) => l.sport === sport && l.name.toLowerCase() === String(row.league).trim().toLowerCase());
  return {
    id: row.id,
    sport,
    leagueId: known ? known.id : `${CUSTOM_LEAGUE}-${slug(row.league)}`,
    leagueName: known ? known.name : row.league,
    country: known ? known.country : "ESBet",
    home: row.home,
    away: row.away,
    startTime: start,
    status,
    clock: status === "live" ? "Awaiting result" : status === "finished" ? (row.status === "void" ? "Cancelled" : "FT") : null,
    // a bout has no goals-style score to show
    score: row.status === "settled" && !isFightSport(sport) && row.home_score !== null && row.away_score !== null ? [Number(row.home_score), Number(row.away_score)] : null,
    markets: full ? markets : summarize(sport, markets),
    marketCount: markets.filter((m) => !m.suspended).length,
  };
}

/** How one selection ended, from the result staff entered. */
export function resultOf(row: Row, marketId: string, selectionId: string): SelectionResult {
  if (row.status === "open") return "pending";
  if (row.status === "void") return "void";
  const winner = parse<Record<string, string>>(row.results, {})[marketId];
  return !winner || winner === "void" ? "void" : winner === selectionId ? "won" : "lost";
}

// read on every list request, so kept for a few seconds per server instance
let cache: { at: number; rows: Row[] } = { at: 0, rows: [] };
/** Call after staff create, change or settle a match, so this instance shows it at once. */
export const forgetCustomEvents = () => void (cache = { at: 0, rows: [] });

export async function listEvents(now: number, filter: { sport?: string; league?: string; status?: "live" | "upcoming" } = {}): Promise<SportEvent[]> {
  if (now - cache.at > 5000 || now < cache.at) {
    const rows = await query("SELECT * FROM custom_events WHERE status = 'open' OR settled_at > $1 ORDER BY start_time", [now - RESULTS_MS]);
    cache = { at: now, rows: rows.rows };
  }
  return cache.rows
    .map((row) => eventFromRow(row, now, false))
    .filter(
      (ev) =>
        ev.status !== "finished" &&
        (!filter.sport || ev.sport === filter.sport) &&
        (!filter.league || filter.league === CUSTOM_LEAGUE || ev.leagueId === filter.league) &&
        (!filter.status || ev.status === filter.status),
    );
}

async function rowById(id: string): Promise<Row | null> {
  if (!/^c-[a-f0-9]{16}$/.test(id)) return null;
  return (await query("SELECT * FROM custom_events WHERE id = $1", [id])).rows[0] ?? null;
}

export async function getEvent(id: string, now: number): Promise<SportEvent | null> {
  const row = await rowById(id);
  return row ? eventFromRow(row, now, true) : null;
}

export async function selectionStates(keys: string[], now: number): Promise<Record<string, SelectionState | null>> {
  const out: Record<string, SelectionState | null> = {};
  const rows = new Map<string, Row | null>();
  for (const key of keys) {
    const [eventId, marketId, selectionId] = key.split("|");
    if (!rows.has(eventId)) rows.set(eventId, await rowById(eventId));
    const row = rows.get(eventId);
    const ev = row ? eventFromRow(row, now, true) : null;
    const mk = ev?.markets.find((m) => m.id === marketId);
    const sel = mk?.selections.find((s) => s.id === selectionId);
    if (!row || !ev || !mk || !sel) {
      out[key] = null;
      continue;
    }
    out[key] = {
      odds: sel.odds,
      eventStatus: ev.status,
      result: resultOf(row, marketId, selectionId),
      score: ev.score,
      clock: ev.clock,
      info: { home: ev.home, away: ev.away, leagueName: ev.leagueName, marketName: mk.name, selectionLabel: sel.label, startTime: ev.startTime },
    };
  }
  return out;
}
