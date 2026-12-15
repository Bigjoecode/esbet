import "server-only";

/**
 * Virtual sports: leagues of invented teams that play a round every three
 * minutes, around the clock. Betting closes at kick-off and the match then
 * plays out in about a minute. Football and basketball are both offered; each
 * is one entry in VIRTUAL_SPORTS.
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
import { VIRTUAL_SPORTS, virtualByEventId, virtualByLeague, type VirtualSport } from "../virtuals";

/** The invented league behind one virtual sport. */
function leagueOf(vs: VirtualSport): League {
  return {
    id: vs.league,
    sport: vs.sport,
    name: vs.name,
    country: "Virtual",
    cc: "us",
    window: [0, 24],
    perDay: [0, 0],
    base: vs.base,
    teams: vs.teams,
  };
}

/** The sport's real periods, sped up so a match is over in about a minute. */
function timingOf(vs: VirtualSport): SportConfig {
  const sport = SPORTS[vs.sport];
  return {
    ...sport,
    periods: sport.periods.map((p) => ({ ...p, real: vs.periodSeconds / 60 })),
    breaks: sport.breaks.map(() => vs.breakSeconds / 60),
  };
}

/** How long a match takes in real time, in milliseconds. */
function matchMs(vs: VirtualSport): number {
  const sport = SPORTS[vs.sport];
  return (sport.periods.length * vs.periodSeconds + sport.breaks.length * vs.breakSeconds) * 1000;
}

/** Finished rounds stay on the list this long, as results. */
const resultsMs = (vs: VirtualSport) => 2 * vs.cycleMs;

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

const currentRound = (vs: VirtualSport, now: number) => Math.floor(now / vs.cycleMs);

/** The matches of one round. Who plays whom is public; only the results are secret. */
function fixtures(vs: VirtualSport, round: number): Fixture[] {
  const league = leagueOf(vs);
  const r = rng(hash(`virtual-draw:${vs.prefix}:${round}`));
  const n = vs.teams.length;
  const order = vs.teams.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const strength = (i: number) => 1.45 - 0.7 * (i / (n - 1));
  return Array.from({ length: Math.floor(n / 2) }, (_, i) => ({
    id: `${vs.prefix}-${round}-${i}`,
    league,
    home: vs.teams[order[2 * i]],
    away: vs.teams[order[2 * i + 1]],
    sh: strength(order[2 * i]),
    sa: strength(order[2 * i + 1]),
    startTime: round * vs.cycleMs,
  }));
}

function build(vs: VirtualSport, fx: Fixture, key: string, now: number, full: boolean): SportEvent {
  const seed = createHmac("sha256", key).update(fx.id).digest().readUInt32BE(0);
  return buildEvent(fx, now, full, { seed, timing: timingOf(vs), preMatchOnly: true });
}

/** Recent results, the round in play, and the rounds open for betting, in kick-off order. */
export async function listEvents(now: number, league?: string): Promise<SportEvent[]> {
  const vs = league ? virtualByLeague(league) : VIRTUAL_SPORTS[0];
  if (!vs) return [];
  const key = await getSecret();
  const cur = currentRound(vs, now);
  const first = Math.floor((now - matchMs(vs) - resultsMs(vs)) / vs.cycleMs) + 1;
  const out: SportEvent[] = [];
  for (let round = first; round <= cur + vs.roundsAhead; round++) {
    for (const fx of fixtures(vs, round)) out.push(build(vs, fx, key, now, false));
  }
  return out;
}

export async function getEvent(id: string, now: number): Promise<SportEvent | null> {
  const vs = virtualByEventId(id);
  if (!vs) return null;
  const match = new RegExp(`^${vs.prefix}-(\\d{1,12})-(\\d+)$`).exec(id);
  if (!match) return null;
  const round = Number(match[1]);
  // any past round can be looked up, so old bets always settle; future ones only while open for betting
  if (round > currentRound(vs, now) + vs.roundsAhead) return null;
  const fx = fixtures(vs, round)[Number(match[2])];
  return fx ? build(vs, fx, await getSecret(), now, true) : null;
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
