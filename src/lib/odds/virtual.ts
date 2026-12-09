import "server-only";

/**
 * Virtual football: a league of invented teams that plays a round every three
 * minutes, around the clock. Betting closes at kick-off and the match then
 * plays out in about a minute.
 *
 * A match's result comes from a secret stored in the database, so it cannot be
 * worked out from this code. Rounds are numbered from the clock, so any server
 * can show or settle any round, past or future, without storing matches.
 */
import { createHmac, randomBytes } from "node:crypto";
import { SPORTS, type League, type SportConfig } from "../catalog";
import { buildEvent, hash, rng, settle, type Fixture } from "../engine";
import { query } from "../server/db";
import type { SelectionState, SportEvent } from "../types";
import {
  VIRTUAL_BREAK_SECONDS,
  VIRTUAL_CYCLE_MS,
  VIRTUAL_HALF_SECONDS,
  VIRTUAL_LEAGUE,
  VIRTUAL_MATCH_MS,
  VIRTUAL_ROUNDS_AHEAD,
  VIRTUAL_TEAMS,
} from "../virtuals";

const LEAGUE: League = {
  id: VIRTUAL_LEAGUE,
  sport: "football",
  name: "Virtual League",
  country: "Virtual",
  cc: "us",
  window: [0, 24],
  perDay: [0, 0],
  base: 1.35,
  teams: VIRTUAL_TEAMS,
};

/** Football's 90 minutes, played in about 70 seconds. */
const TIMING: SportConfig = {
  ...SPORTS.football,
  periods: SPORTS.football.periods.map((p) => ({ ...p, real: VIRTUAL_HALF_SECONDS / 60 })),
  breaks: [VIRTUAL_BREAK_SECONDS / 60],
};

/** Finished rounds stay on the list this long, as results. */
const RESULTS_MS = 2 * VIRTUAL_CYCLE_MS;

let secret: string | null = null;
/** The secret that decides results. Created once, on first use, and kept in the database. */
async function getSecret(): Promise<string> {
  if (secret) return secret;
  await query(
    "INSERT INTO feed_sync (key, info) VALUES ('virtual:secret', $1) ON CONFLICT (key) DO NOTHING",
    [randomBytes(32).toString("hex")],
  );
  const row = (await query("SELECT info FROM feed_sync WHERE key = 'virtual:secret'")).rows[0];
  secret = row.info as string;
  return secret;
}

const currentRound = (now: number) => Math.floor(now / VIRTUAL_CYCLE_MS);

/** The matches of one round. Who plays whom is public; only the results are secret. */
function fixtures(round: number): Fixture[] {
  const r = rng(hash(`virtual-draw:${round}`));
  const n = VIRTUAL_TEAMS.length;
  const order = VIRTUAL_TEAMS.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const strength = (i: number) => 1.45 - 0.7 * (i / (n - 1));
  return Array.from({ length: n / 2 }, (_, i) => ({
    id: `v-${round}-${i}`,
    league: LEAGUE,
    home: VIRTUAL_TEAMS[order[2 * i]],
    away: VIRTUAL_TEAMS[order[2 * i + 1]],
    sh: strength(order[2 * i]),
    sa: strength(order[2 * i + 1]),
    startTime: round * VIRTUAL_CYCLE_MS,
  }));
}

function build(fx: Fixture, key: string, now: number, full: boolean): SportEvent {
  const seed = createHmac("sha256", key).update(fx.id).digest().readUInt32BE(0);
  return buildEvent(fx, now, full, { seed, timing: TIMING, preMatchOnly: true });
}

/** Recent results, the round in play, and the rounds open for betting, in kick-off order. */
export async function listEvents(now: number): Promise<SportEvent[]> {
  const key = await getSecret();
  const cur = currentRound(now);
  const first = Math.floor((now - VIRTUAL_MATCH_MS - RESULTS_MS) / VIRTUAL_CYCLE_MS) + 1;
  const out: SportEvent[] = [];
  for (let round = first; round <= cur + VIRTUAL_ROUNDS_AHEAD; round++) {
    for (const fx of fixtures(round)) out.push(build(fx, key, now, false));
  }
  return out;
}

export async function getEvent(id: string, now: number): Promise<SportEvent | null> {
  const match = /^v-(\d{1,12})-(\d)$/.exec(id);
  if (!match) return null;
  const round = Number(match[1]);
  // any past round can be looked up, so old bets always settle; future ones only while open for betting
  if (round > currentRound(now) + VIRTUAL_ROUNDS_AHEAD) return null;
  const fx = fixtures(round)[Number(match[2])];
  return fx ? build(fx, await getSecret(), now, true) : null;
}

export async function selectionStates(keys: string[], now: number): Promise<Record<string, SelectionState | null>> {
  const out: Record<string, SelectionState | null> = {};
  const events = new Map<string, SportEvent | null>();
  for (const key of keys) {
    const [eventId, marketId, selectionId] = key.split("|");
    if (!events.has(eventId)) events.set(eventId, await getEvent(eventId, now));
    const ev = events.get(eventId);
    const mk = ev?.markets.find((m) => m.id === marketId);
    const sel = mk?.selections.find((s) => s.id === selectionId);
    if (!ev || !mk || !sel) {
      out[key] = null;
      continue;
    }
    out[key] = {
      odds: sel.odds,
      eventStatus: ev.status,
      result: ev.status === "finished" && ev.score ? settle(marketId, selectionId, ev.score) : "pending",
      score: ev.score,
      clock: ev.clock,
      info: {
        home: ev.home,
        away: ev.away,
        leagueName: ev.leagueName,
        marketName: mk.name,
        selectionLabel: sel.label,
        startTime: ev.startTime,
      },
    };
  }
  return out;
}
