import "server-only";

/** Back office: create, price, settle and cancel house matches (see ../odds/custom). */
import { randomBytes } from "node:crypto";
import { SPORTS } from "../catalog";
import { forgetCustomEvents } from "../odds/custom";
import { fightsAwaitingResult, setFightResult } from "../odds/feed";
import type { Market, SportId } from "../types";
import { settleOpenBets } from "./account";
import { ApiError } from "./auth";
import { query, transaction, type Row } from "./db";

const MAX_MARKETS = 12;
const MAX_ODDS = 1000;

const text = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const parse = <T>(value: unknown, fallback: T): T => (typeof value === "string" ? (JSON.parse(value) as T) : ((value ?? fallback) as T));

const log = (adminId: string, action: string, target: string, detail = "") =>
  query("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [Date.now(), adminId, action, target, detail]);

/** Check the markets staff typed and store them in the shape the site prices from. */
function cleanMarkets(input: unknown): Market[] {
  if (!Array.isArray(input) || input.length === 0) throw new ApiError(400, "Add at least one market with odds.");
  if (input.length > MAX_MARKETS) throw new ApiError(400, `A match can have up to ${MAX_MARKETS} markets.`);
  const seen = new Set<string>();
  return input.map((raw, i) => {
    const m = (raw ?? {}) as { id?: unknown; name?: unknown; selections?: unknown };
    const id = String(m.id ?? "");
    const name = text(m.name, 40);
    if (!/^(1x2|ml|btts|ou:\d{1,3}(\.5)?|m\d{1,2})$/.test(id) || seen.has(id)) throw new ApiError(400, `Market ${i + 1}: this market is already on the match, or is not valid.`);
    seen.add(id);
    if (name.length < 2) throw new ApiError(400, `Market ${i + 1}: give the market a name.`);
    const list = Array.isArray(m.selections) ? m.selections : [];
    if (list.length < 2 || list.length > 8) throw new ApiError(400, `${name}: a market needs between 2 and 8 outcomes.`);
    const ids = new Set<string>();
    const selections = list.map((rawSel) => {
      const s = (rawSel ?? {}) as { id?: unknown; label?: unknown; odds?: unknown };
      const sid = String(s.id ?? "");
      const label = text(s.label, 40);
      const odds = Math.round(Number(s.odds) * 100) / 100;
      if (!/^[A-Za-z0-9]{1,8}$/.test(sid) || ids.has(sid)) throw new ApiError(400, `${name}: an outcome is not valid.`);
      ids.add(sid);
      if (!label) throw new ApiError(400, `${name}: every outcome needs a name.`);
      if (!Number.isFinite(odds) || odds < 1.01 || odds > MAX_ODDS) throw new ApiError(400, `${name}, ${label}: odds must be between 1.01 and ${MAX_ODDS}.`);
      return { id: sid, label, odds };
    });
    const type = id.split(":")[0];
    const group: Market["group"] = type === "1x2" || type === "ml" ? "main" : type === "ou" || type === "btts" ? "goals" : "other";
    return { id, name, group, suspended: false, selections };
  });
}

/** Create a house match, or change one that has not started yet. */
export async function saveMatch(adminId: string, input: unknown) {
  const body = (input ?? {}) as Record<string, unknown>;
  const sport = String(body.sport ?? "") as SportId;
  if (!SPORTS[sport]) throw new ApiError(400, "Choose a sport.");
  const home = text(body.home, 40);
  const away = text(body.away, 40);
  const league = text(body.league, 40) || "ESBet Specials";
  if (home.length < 2 || away.length < 2) throw new ApiError(400, "Enter both sides of the match.");
  if (home.toLowerCase() === away.toLowerCase()) throw new ApiError(400, "The two sides must be different.");
  const startTime = Number(body.startTime);
  const now = Date.now();
  if (!Number.isInteger(startTime) || startTime < now + 60_000 || startTime > now + 366 * 86_400_000) {
    throw new ApiError(400, "Choose a start time in the future.");
  }
  const markets = JSON.stringify(cleanMarkets(body.markets));

  let id = String(body.id ?? "");
  if (id) {
    const res = await query(
      "UPDATE custom_events SET sport = $1, league = $2, home = $3, away = $4, start_time = $5, markets = $6::jsonb WHERE id = $7 AND status = 'open' AND start_time > $8 RETURNING id",
      [sport, league, home, away, startTime, markets, id, now],
    );
    if (!res.rows[0]) throw new ApiError(409, "This match has started or been settled, so it can no longer be changed.");
  } else {
    id = `c-${randomBytes(8).toString("hex")}`;
    await query(
      "INSERT INTO custom_events (id, sport, league, home, away, start_time, markets, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'open', $8)",
      [id, sport, league, home, away, startTime, markets, now],
    );
  }
  forgetCustomEvents();
  await log(adminId, body.id ? "change match" : "create match", id, `${home} v ${away}`);
  return { id };
}

/** Pay out everyone with an open bet on this match. */
async function settleBetsOn(eventId: string) {
  const users = await query("SELECT DISTINCT user_id FROM bets WHERE status = 'open' AND selections::text LIKE $1 LIMIT 500", [`%${eventId}%`]);
  for (const row of users.rows) await settleOpenBets(row.user_id);
  return users.rows.length;
}

/**
 * Enter the result of a house match: the winning outcome of each market, or "void" to
 * return stakes on that market. Final. Bets are paid from this straight away.
 */
export async function settleMatch(adminId: string, id: string, input: { winners?: unknown; score?: unknown }) {
  const winners = (input.winners ?? {}) as Record<string, unknown>;
  const now = Date.now();
  const label = await transaction(async (q) => {
    const row: Row | undefined = (await q("SELECT * FROM custom_events WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!row) throw new ApiError(404, "No such match.");
    if (row.status !== "open") throw new ApiError(409, "This match already has a result.");
    if (Number(row.start_time) > now) throw new ApiError(409, "This match has not started yet. To call it off, cancel it instead.");
    const results: Record<string, string> = {};
    for (const m of parse<Market[]>(row.markets, [])) {
      const pick = String(winners[m.id] ?? "");
      if (pick !== "void" && !m.selections.some((s) => s.id === pick)) throw new ApiError(400, `Choose the winning outcome for ${m.name}, or void it.`);
      results[m.id] = pick;
    }
    let score: [number, number] | null = null;
    if (Array.isArray(input.score) && input.score.length === 2 && input.score.every((n) => n !== "" && n !== null)) {
      const [h, a] = input.score.map(Number);
      if (![h, a].every((n) => Number.isInteger(n) && n >= 0 && n <= 999)) throw new ApiError(400, "Enter the final score as whole numbers, or leave it empty.");
      score = [h, a];
    }
    await q("UPDATE custom_events SET status = 'settled', results = $1::jsonb, home_score = $2, away_score = $3, settled_at = $4 WHERE id = $5", [
      JSON.stringify(results),
      score?.[0] ?? null,
      score?.[1] ?? null,
      now,
      id,
    ]);
    return `${row.home} v ${row.away}`;
  });
  forgetCustomEvents();
  const accounts = await settleBetsOn(id);
  await log(adminId, "settle match", id, `${label}, ${accounts} accounts paid or settled`);
  return { accounts };
}

/** Call a house match off: every bet on it is void and stakes go back. */
export async function cancelMatch(adminId: string, id: string) {
  const res = await query("UPDATE custom_events SET status = 'void', settled_at = $1 WHERE id = $2 AND status = 'open' RETURNING home, away", [Date.now(), id]);
  if (!res.rows[0]) throw new ApiError(409, "This match already has a result, or does not exist.");
  forgetCustomEvents();
  const accounts = await settleBetsOn(id);
  await log(adminId, "cancel match", id, `${res.rows[0].home} v ${res.rows[0].away}, ${accounts} accounts refunded`);
  return { accounts };
}

export async function listMatches() {
  const now = Date.now();
  const rows = await query(
    `SELECT c.*, (SELECT COUNT(*) FROM bets b WHERE b.status = 'open' AND b.selections::text LIKE '%' || c.id || '%') AS open_bets
     FROM custom_events c ORDER BY (c.status = 'open') DESC, c.start_time DESC LIMIT 100`,
  );
  return rows.rows.map((r) => ({
    id: r.id as string,
    sport: r.sport as SportId,
    league: r.league as string,
    home: r.home as string,
    away: r.away as string,
    startTime: Number(r.start_time),
    state: r.status === "void" ? "cancelled" : r.status === "settled" ? "settled" : Number(r.start_time) > now ? "upcoming" : "awaiting result",
    markets: parse<Market[]>(r.markets, []),
    results: parse<Record<string, string>>(r.results, {}),
    score: r.home_score !== null && r.away_score !== null ? [Number(r.home_score), Number(r.away_score)] : null,
    openBets: Number(r.open_bets),
  }));
}

/** Fights from the odds feed that have started and need staff to say who won. */
export const listFights = () => fightsAwaitingResult(Date.now());

/** Say who won a fight from the odds feed (the feed publishes no boxing or MMA results). Final. */
export async function settleFight(adminId: string, id: string, winner: unknown) {
  if (winner !== "1" && winner !== "2" && winner !== "X" && winner !== "void") throw new ApiError(400, "Choose who won, a draw, or no contest.");
  const fight = await setFightResult(id, winner);
  if (!fight) throw new ApiError(409, "This fight has not started yet, or already has a result.");
  const accounts = await settleBetsOn(id);
  const outcome = winner === "1" ? `${fight.home} won` : winner === "2" ? `${fight.away} won` : winner === "X" ? "draw" : "no contest, bets void";
  await log(adminId, "settle fight", id, `${fight.home} v ${fight.away}: ${outcome}, ${accounts} accounts settled`);
  return { accounts };
}
