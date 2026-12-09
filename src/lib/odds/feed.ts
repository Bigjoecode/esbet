import "server-only";

/**
 * Real odds feed: The Odds API v4 (https://the-odds-api.com/liveapi/guides/v4/).
 *
 * Fixtures, prices and results are copied into Postgres (feed_events) and served
 * from there, so page views never call the feed directly. A league is refreshed
 * when it is requested and its copy is older than the refresh interval.
 *
 * Betting is pre-match only. The feed has no match clock and its prices reach us
 * minutes late, so every market closes at kick-off.
 */
import { LEAGUES, LEAGUE_BY_ID, type League } from "../catalog";
import { market, settle, signed, summarize } from "../engine";
import type { Market, SelectionState, SportEvent } from "../types";
import { query, type Row } from "../server/db";

const HOST = () => process.env.ODDS_API_BASE ?? "https://api.the-odds-api.com";
const minutes = (name: string, fallback: number) => (Number(process.env[name]) || fallback) * 60_000;

/** How often a league's prices are re-fetched. Each refresh costs 3 credits per league. */
const ODDS_TTL = () => minutes("ODDS_REFRESH_MINUTES", 15);
/** How often results are checked while a league has matches in play. 2 credits per check. */
const SCORES_TTL = () => minutes("ODDS_SCORES_MINUTES", 10);
const DAY = 86_400_000;
/** Credits kept back, so a miscount never runs the allowance to zero. */
const RESERVE = 10;

/**
 * Making the monthly credit allowance last.
 *
 * The feed says how many credits are left after every call. Each time leagues are
 * refreshed, what is left is divided over the days until the allowance resets, and the
 * refresh intervals are stretched until a day's refreshes fit that day's share. With
 * plenty of credits the configured intervals are used unchanged. With few, prices and
 * results simply update less often; with none, nothing is fetched until the reset.
 * Results come first: a missed result means bets that never settle.
 */
interface Pace {
  /** how often each league's prices are fetched, in ms */
  odds: number;
  /** how often results are checked while a league has matches in play, in ms */
  scores: number;
  /** credits that may be spent per day, or null when the allowance is not being rationed */
  perDay: number | null;
}
let pace: Pace = { odds: ODDS_TTL(), scores: SCORES_TTL(), perDay: null };
let savedPace = "";

/** Days until the allowance resets: the 1st of the month (UTC) unless ODDS_RESET_DAY says otherwise. */
function daysToReset(now: number): number {
  const day = Math.min(28, Math.max(1, Math.floor(Number(process.env.ODDS_RESET_DAY)) || 1));
  const d = new Date(now);
  let reset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), day);
  if (reset <= now) reset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, day);
  return Math.max(1, (reset - now) / DAY);
}

/** `leagues` in season, `inPlay` of them with matches waiting for a result. A price refresh costs 3 credits, a results check 2. */
function planPace(now: number, remaining: number | null, leagues: number, inPlay: number): Pace {
  const base: Pace = { odds: ODDS_TTL(), scores: SCORES_TTL(), perDay: null };
  if (remaining === null || !Number.isFinite(remaining) || leagues === 0 || process.env.ODDS_BUDGET === "off") return base;
  const perDay = Math.max(0, remaining - RESERVE) / daysToReset(now);
  const wanted = (3 * leagues * DAY) / base.odds + (2 * inPlay * DAY) / base.scores;
  if (wanted <= perDay) return { ...base, perDay };
  if (perDay <= 0) return { odds: Infinity, scores: Infinity, perDay: 0 };
  // results: up to half the day's credits, never less often than every 48 hours (the feed keeps results for 3 days)
  const scores = inPlay === 0 ? base.scores : Math.min(2 * DAY, Math.max(base.scores, (2 * inPlay * DAY) / Math.min(perDay / 2, 8 * inPlay)));
  const scoresCost = inPlay === 0 ? 0 : (2 * inPlay * DAY) / scores;
  const odds = Math.max(base.odds, (3 * leagues * DAY) / Math.max(perDay - scoresCost, perDay / 4));
  // whole milliseconds: these are compared with integer columns
  return { odds: Math.ceil(odds), scores: Math.ceil(scores), perDay };
}

/**
 * Prices older than this cannot be bet on. A listed match is re-priced once per refresh
 * interval, so anything much older has dropped out of the feed. With no credits left
 * nothing is re-priced, and betting closes on prices more than five days old.
 */
const MAX_PRICE_AGE = () => (Number.isFinite(pace.odds) ? Math.max(ODDS_TTL() * 3, pace.odds * 1.5) : 5 * DAY);
const SPORTS_TTL = 12 * 3_600_000;
const LOCK_MS = 60_000;
const HORIZON = 7 * 86_400_000;
const LIVE_WINDOW = 5 * 3_600_000;
/** The feed keeps results for 3 days. A match with no result after this is refunded. */
const VOID_AFTER = 4 * 86_400_000;

export const feedOn = () => Boolean(process.env.ODDS_API_KEY);
export const isFeedId = (id: string) => id.startsWith("x-");

/** Leagues served from the feed. ODDS_LEAGUES (comma-separated league ids) narrows the list to save credits. */
export function feedLeagues(): League[] {
  const only = (process.env.ODDS_LEAGUES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return LEAGUES.filter((l) => l.feed && (only.length === 0 || only.includes(l.id)));
}

/* ---------- API client ---------- */

async function api<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  const url = new URL(`${HOST()}/v4/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("apiKey", process.env.ODDS_API_KEY ?? "");
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const remaining = res.headers.get("x-requests-remaining");
    if (remaining !== null) {
      await query(
        "INSERT INTO feed_sync (key, fetched_at, info) VALUES ('quota', $1, $2) ON CONFLICT (key) DO UPDATE SET fetched_at = $1, info = $2",
        [Date.now(), remaining],
      );
    }
    if (!res.ok) {
      console.error(`Odds feed ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    // the request URL carries the key, so log the message only
    console.error(`Odds feed ${path} failed: ${err instanceof Error ? err.message : "unknown error"}`);
    return null;
  }
}

/* ---------- pricing ---------- */

interface FeedOutcome {
  name: string;
  price: number;
  point?: number;
}
interface FeedEvent {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: { key: string; markets?: { key: string; outcomes?: FeedOutcome[] }[] }[];
}

/** Bookmaker prices include their margin. Scale the implied probabilities so they sum to 1. */
function fair(prices: number[]): number[] | null {
  if (prices.some((p) => !(p > 1))) return null;
  const implied = prices.map((p) => 1 / p);
  const total = implied.reduce((a, b) => a + b, 0);
  return implied.map((p) => p / total);
}

const average = (rows: number[][]) => rows[0].map((_, i) => rows.reduce((sum, r) => sum + r[i], 0) / rows.length);
const isHalfLine = (point: unknown): point is number => typeof point === "number" && Math.abs(point % 1) === 0.5;

/** The value most bookmakers agree on (used to pick the main total or handicap line). */
function mostCommon<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Build our markets from the bookmakers' prices: strip each bookmaker's margin,
 * average the fair probabilities across bookmakers, then apply our own margin.
 */
function priceEvent(ev: FeedEvent, league: League): Market[] {
  const books = ev.bookmakers ?? [];
  const outcomes = (key: string) =>
    books.map((b) => b.markets?.find((m) => m.key === key)?.outcomes).filter((o): o is FeedOutcome[] => Array.isArray(o));
  const price = (list: FeedOutcome[], name: string) => list.find((o) => o.name === name)?.price ?? 0;
  const out: Market[] = [];

  // match result: three outcomes where the feed prices a draw, otherwise two
  const h2h = outcomes("h2h");
  const withDraw = mostCommon(h2h.map((o) => o.length)) === 3;
  const results = h2h
    .filter((o) => o.length === (withDraw ? 3 : 2))
    .map((o) => {
      const draw = o.find((x) => x.name !== ev.home_team && x.name !== ev.away_team)?.price ?? 0;
      const prices = [price(o, ev.home_team), ...(withDraw ? [draw] : []), price(o, ev.away_team)];
      return fair(prices);
    })
    .filter((p): p is number[] => p !== null);
  if (results.length > 0) {
    const p = average(results);
    if (withDraw) {
      const [p1, pX, p2] = p;
      out.push(
        market("1x2", "1X2", "main", [["1", ev.home_team, p1], ["X", "Draw", pX], ["2", ev.away_team, p2]], false),
        // both derived exactly from the three-way probabilities
        market("dc", "Double Chance", "main", [
          ["1X", `${ev.home_team} or Draw`, p1 + pX],
          ["12", `${ev.home_team} or ${ev.away_team}`, p1 + p2],
          ["X2", `Draw or ${ev.away_team}`, pX + p2],
        ], false),
        market("dnb", "Draw No Bet", "main", [["1", ev.home_team, p1 / (p1 + p2)], ["2", ev.away_team, p2 / (p1 + p2)]], false),
      );
    } else {
      out.push(market("ml", "Winner", "main", [["1", ev.home_team, p[0]], ["2", ev.away_team, p[1]]], false));
    }
  }

  // a league staff settle by hand has only a winner to go on, so nothing else is offered on it
  if (league.manual) return out;

  // totals and handicaps: only x.5 lines, which always settle as a win or a loss
  const totals = outcomes("totals").filter((o) => isHalfLine(o.find((x) => x.name === "Over")?.point));
  const line = mostCommon(totals.map((o) => o.find((x) => x.name === "Over")!.point as number));
  if (line !== undefined) {
    const rows = totals
      .filter((o) => o.find((x) => x.name === "Over")!.point === line)
      .map((o) => fair([price(o, "Over"), price(o, "Under")]))
      .filter((p): p is number[] => p !== null);
    if (rows.length > 0) {
      const [over, under] = average(rows);
      const basketball = league.sport === "basketball";
      out.push(
        market(`${basketball ? "tot" : "ou"}:${line}`, `${basketball ? "Total Points" : "Over/Under"} ${line}`, "goals", [
          ["over", `Over ${line}`, over],
          ["under", `Under ${line}`, under],
        ], false),
      );
    }
  }

  const spreads = outcomes("spreads").filter((o) => isHalfLine(o.find((x) => x.name === ev.home_team)?.point));
  const hcp = mostCommon(spreads.map((o) => o.find((x) => x.name === ev.home_team)!.point as number));
  if (hcp !== undefined) {
    const rows = spreads
      .filter((o) => o.find((x) => x.name === ev.home_team)!.point === hcp)
      .map((o) => fair([price(o, ev.home_team), price(o, ev.away_team)]))
      .filter((p): p is number[] => p !== null);
    if (rows.length > 0) {
      const [home, away] = average(rows);
      out.push(
        market(`hcp:${hcp}`, `Handicap ${signed(hcp)}`, "handicap", [
          ["1", `${ev.home_team} (${signed(hcp)})`, home],
          ["2", `${ev.away_team} (${signed(-hcp)})`, away],
        ], false),
      );
    }
  }
  return out;
}

/* ---------- sync ---------- */

/**
 * Claim the right to refresh `key`. Returns true for one caller per interval,
 * so concurrent requests do not each spend credits on the same refresh.
 * A refresh that fails keeps its claim, which delays the retry by up to a minute.
 */
async function claim(key: string, ttl: number, now: number): Promise<boolean> {
  const res = await query(
    `INSERT INTO feed_sync (key, fetched_at, locked_at) VALUES ($1, 0, $2)
     ON CONFLICT (key) DO UPDATE SET locked_at = $2
     WHERE feed_sync.fetched_at < $3 AND feed_sync.locked_at < $4
     RETURNING key`,
    [key, now, now - ttl, now - Math.min(LOCK_MS, ttl)],
  );
  return res.rows.length > 0;
}

const done = (key: string, info?: string) =>
  query("UPDATE feed_sync SET fetched_at = $1, locked_at = 0, info = COALESCE($2, info) WHERE key = $3", [Date.now(), info ?? null, key]);

async function syncOdds(league: League) {
  const events = await api<FeedEvent[]>(`sports/${league.feed}/odds`, {
    regions: process.env.ODDS_REGIONS ?? "eu",
    markets: league.manual ? "h2h" : "h2h,totals,spreads",
    oddsFormat: "decimal",
  });
  if (!Array.isArray(events)) return;
  const now = Date.now();
  for (const ev of events) {
    const start = Date.parse(ev.commence_time);
    // prices for matches already under way are live odds; we do not offer those
    if (!/^[0-9a-f]{32}$/.test(ev.id) || !Number.isFinite(start) || start <= now) continue;
    const markets = priceEvent(ev, league);
    if (markets.length === 0) continue;
    await query(
      `INSERT INTO feed_events (id, league_id, start_time, home, away, markets, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       ON CONFLICT (id) DO UPDATE SET start_time = $3, home = $4, away = $5, markets = $6::jsonb, updated_at = $7`,
      [`x-${ev.id}`, league.id, start, ev.home_team, ev.away_team, JSON.stringify(markets), now],
    );
  }
  await done(`odds:${league.id}`);
}

interface FeedScore {
  id: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: { name: string; score: string }[] | null;
}

async function syncScores(league: League) {
  const games = await api<FeedScore[]>(`sports/${league.feed}/scores`, { daysFrom: "3" });
  if (!Array.isArray(games)) return;
  for (const g of games) {
    const home = Number(g.scores?.find((s) => s.name === g.home_team)?.score);
    const away = Number(g.scores?.find((s) => s.name === g.away_team)?.score);
    if (!Number.isInteger(home) || !Number.isInteger(away)) continue;
    // a result is final once recorded: never overwrite a completed match
    await query(
      "UPDATE feed_events SET home_score = $1, away_score = $2, completed = $3 WHERE id = $4 AND completed = FALSE",
      [home, away, g.completed === true, `x-${g.id}`],
    );
  }
  await done(`scores:${league.id}`);
}

/** Bring the given leagues up to date if their copy is stale. Failures leave the old copy in place. */
async function ensureFresh(leagues: League[], now: number) {
  if (!feedOn() || leagues.length === 0) return;
  try {
    const sync = new Map((await query("SELECT * FROM feed_sync")).rows.map((r) => [r.key as string, r]));
    const stale = (key: string, ttl: number) => Number(sync.get(key)?.fetched_at ?? 0) < now - ttl;

    // the free /sports call says which leagues are in season, so idle leagues cost nothing
    if (stale("sports", SPORTS_TTL) && (await claim("sports", SPORTS_TTL, now))) {
      const sports = await api<{ key: string; active: boolean }[]>("sports");
      if (Array.isArray(sports)) {
        const active = sports.filter((s) => s.active).map((s) => s.key).join(",");
        await done("sports", active);
        sync.set("sports", { info: active });
      }
    }
    const activeInfo = sync.get("sports")?.info as string | undefined;
    const active = activeInfo ? new Set(activeInfo.split(",")) : null;

    const inPlay = await query(
      "SELECT DISTINCT league_id FROM feed_events WHERE completed = FALSE AND start_time <= $1 AND start_time > $2",
      [now, now - VOID_AFTER],
    );
    const awaitingResult = new Set(inPlay.rows.map((r) => r.league_id));

    // ration what is left of the month's credits across every league the site carries, not just the ones asked for now
    const carried = feedLeagues().filter((l) => !active || active.has(l.feed!));
    const quota = sync.get("quota")?.info;
    pace = planPace(
      now,
      quota === undefined || quota === null ? null : Number(quota),
      carried.length,
      carried.filter((l) => !l.manual && awaitingResult.has(l.id)).length,
    );
    const hours = (ms: number) => (Number.isFinite(ms) ? Math.round((ms / 3_600_000) * 10) / 10 : null);
    const summary = JSON.stringify({ creditsPerDay: pace.perDay === null ? null : Math.round(pace.perDay * 10) / 10, pricesEveryHours: hours(pace.odds), resultsEveryHours: hours(pace.scores), leagues: carried.length });
    if (summary !== savedPace) {
      savedPace = summary;
      await query("INSERT INTO feed_sync (key, fetched_at, info) VALUES ('pace', $1, $2) ON CONFLICT (key) DO UPDATE SET fetched_at = $1, info = $2", [now, summary]);
    }

    await Promise.all(
      leagues.flatMap((league) => {
        const jobs: Promise<void>[] = [];
        const oddsKey = `odds:${league.id}`;
        if ((!active || active.has(league.feed!)) && stale(oddsKey, pace.odds)) {
          jobs.push(claim(oddsKey, pace.odds, now).then((mine) => (mine ? syncOdds(league) : undefined)));
        }
        const scoresKey = `scores:${league.id}`;
        if (!league.manual && awaitingResult.has(league.id) && stale(scoresKey, pace.scores)) {
          jobs.push(claim(scoresKey, pace.scores, now).then((mine) => (mine ? syncScores(league) : undefined)));
        }
        return jobs;
      }),
    );
  } catch (err) {
    console.error("Odds feed sync failed", err);
  }
}

/* ---------- reading ---------- */

const closed = (markets: Market[]): Market[] =>
  markets.map((m) => ({ ...m, suspended: true, selections: m.selections.map((s) => ({ ...s, odds: null })) }));

function parseMarkets(row: Row): Market[] {
  return typeof row.markets === "string" ? JSON.parse(row.markets) : row.markets;
}

function toEvent(row: Row, now: number, full: boolean): SportEvent | null {
  const league = LEAGUE_BY_ID[row.league_id];
  if (!league) return null;
  const start = Number(row.start_time);
  const hasScore = row.home_score !== null && row.away_score !== null;
  const status = now < start ? "upcoming" : row.completed ? "finished" : "live";
  const bettable = status === "upcoming" && now - Number(row.updated_at) <= MAX_PRICE_AGE();
  const all = bettable ? parseMarkets(row) : closed(parseMarkets(row));
  return {
    id: row.id,
    sport: league.sport,
    leagueId: league.id,
    leagueName: league.name,
    country: league.country,
    home: row.home,
    away: row.away,
    startTime: start,
    status,
    clock: status === "finished" ? "FT" : status === "live" && league.manual ? "Awaiting result" : null,
    // a fight's stored "score" only records who won (see setFightResult), so it is not shown
    score: status !== "upcoming" && hasScore && !league.manual ? [Number(row.home_score), Number(row.away_score)] : null,
    markets: full ? all : summarize(league.sport, all),
    marketCount: all.filter((m) => !m.suspended).length,
  };
}

export async function listEvents(
  now: number,
  filter: { sport?: string; league?: string; status?: "live" | "upcoming" } = {},
): Promise<SportEvent[]> {
  const leagues = feedLeagues().filter(
    (l) => (!filter.sport || l.sport === filter.sport) && (!filter.league || l.id === filter.league),
  );
  if (leagues.length === 0) return [];
  await ensureFresh(leagues, now);

  const ids = new Set(leagues.map((l) => l.id));
  const rows = await query(
    "SELECT * FROM feed_events WHERE completed = FALSE AND start_time > $1 AND start_time < $2 ORDER BY start_time, id",
    [now - LIVE_WINDOW, now + HORIZON],
  );
  const events = rows.rows
    .filter((r) => ids.has(r.league_id))
    .map((r) => toEvent(r, now, false))
    .filter((e): e is SportEvent => e !== null && (!filter.status || e.status === filter.status));
  return events.sort(
    (a, b) => Number(b.status === "live") - Number(a.status === "live") || a.startTime - b.startTime,
  );
}

export async function getEvent(id: string, now: number): Promise<SportEvent | null> {
  const find = () => query("SELECT * FROM feed_events WHERE id = $1", [id]);
  let row = (await find()).rows[0];
  if (!row) return null;
  const league = LEAGUE_BY_ID[row.league_id];
  if (league?.feed) {
    await ensureFresh([league], now);
    row = (await find()).rows[0] ?? row;
  }
  return toEvent(row, now, true);
}

/** Current price and result for selections on feed events, keyed eventId|marketId|selectionId. */
export async function selectionStates(keys: string[], now: number): Promise<Record<string, SelectionState | null>> {
  const out: Record<string, SelectionState | null> = {};
  const eventIds = [...new Set(keys.map((k) => k.split("|")[0]))];
  if (eventIds.length === 0) return out;

  const marks = eventIds.map((_, i) => `$${i + 1}`).join(", ");
  const load = async () =>
    new Map((await query(`SELECT * FROM feed_events WHERE id IN (${marks})`, eventIds)).rows.map((r) => [r.id as string, r]));

  let rows = await load();
  const leagues = [...new Set([...rows.values()].map((r) => r.league_id as string))]
    .map((id) => LEAGUE_BY_ID[id])
    .filter((l): l is League => Boolean(l?.feed));
  if (leagues.length > 0) {
    await ensureFresh(leagues, now);
    rows = await load();
  }

  for (const key of keys) {
    const [eventId, marketId, selectionId] = key.split("|");
    const row = rows.get(eventId);
    const ev = row && toEvent(row, now, true);
    if (!row || !ev || !marketId || !selectionId) {
      out[key] = null;
      continue;
    }
    const mk = ev.markets.find((m) => m.id === marketId);
    const sel = mk?.selections.find((s) => s.id === selectionId);
    const unresolved = ev.status === "live" && now - ev.startTime > VOID_AFTER;
    const recorded: [number, number] | null =
      row.home_score !== null && row.away_score !== null ? [Number(row.home_score), Number(row.away_score)] : null;
    const noContest = recorded !== null && recorded[0] < 0;
    out[key] = {
      // a line the feed no longer prices cannot be bet on, but an existing bet on it still settles
      odds: sel?.odds ?? null,
      eventStatus: unresolved ? "finished" : ev.status,
      result: unresolved || (ev.status === "finished" && noContest) ? "void" : ev.status === "finished" && recorded ? settle(marketId, selectionId, recorded) : "pending",
      score: ev.score,
      clock: ev.clock,
      info: {
        home: ev.home,
        away: ev.away,
        leagueName: ev.leagueName,
        marketName: mk?.name ?? marketId,
        selectionLabel: sel?.label ?? selectionId,
        startTime: ev.startTime,
      },
    };
  }
  return out;
}

/** For the health endpoint: is the feed on, and how many credits are left this month. */
export async function feedStatus() {
  if (!feedOn()) return { mode: "simulated" as const };
  const rows = (await query("SELECT key, info FROM feed_sync WHERE key IN ('quota', 'pace')")).rows;
  const quota = rows.find((r) => r.key === "quota")?.info;
  let pacing: Record<string, number | null> | null = null;
  try {
    pacing = JSON.parse(rows.find((r) => r.key === "pace")?.info ?? "null");
  } catch {}
  return { mode: "the-odds-api" as const, creditsRemaining: quota === undefined ? null : Number(quota), pacing };
}

/* ---------- results entered by staff (boxing, MMA) ---------- */

const manualLeagueIds = () => LEAGUES.filter((l) => l.feed && l.manual).map((l) => l.id);

/** Fights that have started and have no result yet: staff must say who won. */
export async function fightsAwaitingResult(now: number) {
  const ids = manualLeagueIds();
  if (ids.length === 0) return [];
  const rows = await query(
    "SELECT id, league_id, start_time, home, away FROM feed_events WHERE completed = FALSE AND start_time <= $1 AND start_time > $2 ORDER BY start_time",
    [now, now - VOID_AFTER],
  );
  return rows.rows
    .filter((r) => ids.includes(r.league_id))
    .map((r) => ({
      id: r.id as string,
      sport: LEAGUE_BY_ID[r.league_id].sport,
      home: r.home as string,
      away: r.away as string,
      startTime: Number(r.start_time),
      // with no result the bets are refunded at this time
      voidsAt: Number(r.start_time) + VOID_AFTER,
    }));
}

/**
 * Record who won a fight. The winner is stored as a 1-0, 0-1 or 1-1 "score", which is all
 * the winner markets need; -1 marks a no contest, where every bet is void. Final once set.
 */
export async function setFightResult(id: string, winner: "1" | "2" | "X" | "void"): Promise<{ home: string; away: string } | null> {
  const score = { "1": [1, 0], "2": [0, 1], X: [1, 1], void: [-1, -1] }[winner];
  const ids = manualLeagueIds();
  const res = await query(
    "UPDATE feed_events SET home_score = $1, away_score = $2, completed = TRUE WHERE id = $3 AND completed = FALSE AND start_time <= $4 AND league_id = ANY($5) RETURNING home, away",
    [score[0], score[1], id, Date.now(), ids],
  );
  return res.rows[0] ? { home: res.rows[0].home, away: res.rows[0].away } : null;
}
