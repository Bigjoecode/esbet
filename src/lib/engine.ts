/**
 * Demo odds engine.
 *
 * Everything here is a pure function of (event id, current time): fixtures are
 * generated from a seed per league per day, each match is simulated from a seed
 * per fixture, and live odds are priced from the current score and time left.
 * That keeps the server stateless, so any instance can price or settle any bet.
 *
 * To go to production, replace this module with a real odds feed provider that
 * exposes the same three functions: listEvents, getEvent and selectionState.
 */
import { LEAGUES, LEAGUE_BY_ID, SPORTS, type League, type SportConfig } from "./catalog";
import type {
  EventStatus,
  Market,
  SelectionResult,
  SelectionState,
  SportEvent,
  SportId,
} from "./types";

const DAY = 86_400_000;
const MARGIN = 0.065;
const MAX_ODDS = 200;

/* ---------- seeded randomness ---------- */

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function samplePoisson(r: () => number, lambda: number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > limit);
  return k - 1;
}

function sampleNormal(r: () => number): number {
  const u = Math.max(r(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/** Standard normal CDF. */
function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/* ---------- fixtures ---------- */

export interface Fixture {
  id: string;
  league: League;
  home: string;
  away: string;
  /** strength ratings */
  sh: number;
  sa: number;
  startTime: number;
}

const scheduleCache = new Map<string, Fixture[]>();

function schedule(league: League, day: number): Fixture[] {
  const key = `${league.id}:${day}`;
  const cached = scheduleCache.get(key);
  if (cached) return cached;

  const r = rng(hash(key));
  const n = league.teams.length;
  const order = league.teams.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const [min, max] = league.perDay;
  const count = Math.min(Math.floor(n / 2), min + Math.floor(r() * (max - min + 1)));
  const [ws, we] = league.window;
  const slots = Math.max(1, Math.round((we - ws) * 4));
  const strength = (i: number) => 1.55 - 0.85 * (i / (n - 1));

  const fixtures: Fixture[] = [];
  for (let i = 0; i < count; i++) {
    const h = order[2 * i];
    const a = order[2 * i + 1];
    const slot = Math.floor(r() * slots);
    fixtures.push({
      id: `${league.id}_${day}_${i}`,
      league,
      home: league.teams[h],
      away: league.teams[a],
      sh: strength(h),
      sa: strength(a),
      startTime: day * DAY + (ws + slot / 4) * 3_600_000,
    });
  }
  if (scheduleCache.size > 2000) scheduleCache.clear();
  scheduleCache.set(key, fixtures);
  return fixtures;
}

function findFixture(id: string, now: number): Fixture | null {
  const parts = id.split("_");
  if (parts.length !== 3) return null;
  const league = LEAGUE_BY_ID[parts[0]];
  const day = Number(parts[1]);
  const idx = Number(parts[2]);
  if (!league || !Number.isInteger(day) || !Number.isInteger(idx)) return null;
  if (Math.abs(day - Math.floor(now / DAY)) > 400) return null;
  return schedule(league, day).find((f) => f.id === id) ?? null;
}

/* ---------- match simulation ---------- */

type Sim =
  | { kind: "poisson"; lh: number; la: number; goals: { min: number; team: 0 | 1 }[] }
  | {
      kind: "normal";
      mu: number;
      sd: number;
      muT: number;
      sdT: number;
      final: [number, number];
      phase: [number, number];
    }
  | {
      /**
       * A boxing bout. `final` is rounds credited to each fighter: a stoppage in round R is
       * [R, 0] or [0, R], a points decision shares the scheduled rounds, a draw splits them.
       * So the winner has the higher number and the two add up to the rounds fought.
       */
      kind: "fight";
      p1: number;
      pX: number;
      p2: number;
      /** chance the bout ends inside the distance */
      pKO: number;
      rounds: number;
      final: [number, number];
      /** game minutes at which the bout ends */
      endMin: number;
    };

const simCache = new Map<string, Sim>();

function simulate(fx: Fixture, seed?: number): Sim {
  const cached = simCache.get(fx.id);
  if (cached) return cached;

  const sport = SPORTS[fx.league.sport];
  const r = rng(seed ?? hash(`sim:${fx.id}`));
  const ratio = fx.sh / fx.sa;
  let sim: Sim;

  if (sport.model === "poisson") {
    const reg = sport.periods.reduce((s, p) => s + p.game, 0);
    const lh = fx.league.base * 1.1 * Math.pow(ratio, 0.75);
    const la = fx.league.base * 0.92 * Math.pow(ratio, -0.75);
    const goals: { min: number; team: 0 | 1 }[] = [];
    const gh = samplePoisson(r, lh);
    const ga = samplePoisson(r, la);
    for (let i = 0; i < gh; i++) goals.push({ min: r() * reg, team: 0 });
    for (let i = 0; i < ga; i++) goals.push({ min: r() * reg, team: 1 });
    goals.sort((x, y) => x.min - y.min);
    sim = { kind: "poisson", lh, la, goals };
  } else if (sport.model === "fight") {
    const rounds = sport.periods.length;
    const perRound = sport.periods[0].game;
    const q = Math.pow(fx.sh, 3) / (Math.pow(fx.sh, 3) + Math.pow(fx.sa, 3));
    const short = rounds < 10; // MMA: more finishes, almost no draws
    const pKO = short ? 0.55 : 0.5;
    const pDraw = short ? 0.02 : 0.06; // of bouts that go to the judges
    const pX = (1 - pKO) * pDraw;
    let final: [number, number];
    let endMin = rounds * perRound;
    if (r() < pKO) {
      const round = 1 + Math.floor(r() * rounds);
      final = r() < q ? [round, 0] : [0, round];
      endMin = round * perRound;
    } else if (r() < pDraw) {
      final = [rounds / 2, rounds / 2];
    } else {
      const won = Math.floor(rounds / 2) + 1 + Math.floor(r() * Math.min(4, Math.ceil(rounds / 2) - 1));
      // the loser always keeps at least one round, so a decision never reads as a stoppage
      final = r() < q ? [won, rounds - won] : [rounds - won, won];
    }
    sim = { kind: "fight", p1: q * (1 - pX), pX, p2: (1 - q) * (1 - pX), pKO, rounds, final, endMin };
  } else {
    const muT = fx.league.base;
    const scale = muT / 228;
    const mu = (9 * Math.log(ratio) + 2.5) * scale;
    const sd = 12 * scale;
    const sdT = 17 * scale;
    let margin = Math.round(mu + sd * sampleNormal(r));
    if (margin === 0) margin = r() < 0.5 ? 1 : -1;
    const total = Math.round(muT + sdT * sampleNormal(r));
    const home = Math.round((total + margin) / 2);
    sim = {
      kind: "normal",
      mu,
      sd,
      muT,
      sdT,
      final: [home, home - margin],
      phase: [r() * 6.283, r() * 6.283],
    };
  }
  if (simCache.size > 5000) simCache.clear();
  simCache.set(fx.id, sim);
  return sim;
}

interface Clock {
  status: EventStatus;
  /** minutes elapsed on the game clock */
  gameMin: number;
  /** total regulation minutes */
  total: number;
  display: string | null;
}

function clockAt(sport: SportConfig, start: number, now: number): Clock {
  const total = sport.periods.reduce((s, p) => s + p.game, 0);
  if (now < start) return { status: "upcoming", gameMin: 0, total, display: null };

  let e = (now - start) / 60_000;
  let g = 0;
  for (let i = 0; i < sport.periods.length; i++) {
    const p = sport.periods[i];
    if (e < p.real) {
      const inPeriod = (e * p.game) / p.real;
      const display =
        sport.id === "football"
          ? `${Math.min(g + p.game, Math.floor(g + inPeriod) + 1)}'`
          : `${p.label} ${Math.min(p.game, Math.floor(inPeriod) + 1)}'`;
      return { status: "live", gameMin: g + inPeriod, total, display };
    }
    e -= p.real;
    g += p.game;
    if (i < sport.breaks.length) {
      if (e < sport.breaks[i]) {
        return { status: "live", gameMin: g, total, display: sport.breakLabel };
      }
      e -= sport.breaks[i];
    }
  }
  return { status: "finished", gameMin: total, total, display: "FT" };
}

function scoreAt(sim: Sim, clock: Clock): [number, number] {
  if (sim.kind === "fight") return sim.final;
  if (sim.kind === "poisson") {
    const s: [number, number] = [0, 0];
    for (const goal of sim.goals) if (goal.min <= clock.gameMin) s[goal.team]++;
    return s;
  }
  const f = Math.min(1, clock.gameMin / clock.total);
  const part = (final: number, phase: number) => {
    const g = f + 0.03 * Math.sin(4 * Math.PI * f + phase) * Math.sin(Math.PI * f);
    return Math.round(final * Math.min(1, Math.max(0, g)));
  };
  return [part(sim.final[0], sim.phase[0]), part(sim.final[1], sim.phase[1])];
}

/* ---------- pricing ---------- */

type Outcome = [id: string, label: string, p: number];

export function market(
  id: string,
  name: string,
  group: Market["group"],
  outcomes: Outcome[],
  closed: boolean,
): Market {
  const suspended = closed || outcomes.some(([, , p]) => p > 0.97 || !Number.isFinite(p));
  return {
    id,
    name,
    group,
    suspended,
    selections: outcomes.map(([sid, label, p]) => ({
      id: sid,
      label,
      odds: suspended
        ? null
        : p < 0.003
          ? MAX_ODDS
          : Math.min(MAX_ODDS, Math.max(1.01, Math.round(100 / (p * (1 + MARGIN))) / 100)),
    })),
  };
}

function pmf(lambda: number, size: number): number[] {
  const out = [Math.exp(-lambda)];
  for (let k = 1; k < size; k++) out.push((out[k - 1] * lambda) / k);
  return out;
}

/** Boxing and MMA markets. Priced before the bout only: betting closes at the first bell. */
function fightMarkets(fx: Fixture, sim: Extract<Sim, { kind: "fight" }>): Market[] {
  const out = [
    market("1x2", "Fight Result", "main", [["1", fx.home, sim.p1], ["X", "Draw", sim.pX], ["2", fx.away, sim.p2]], false),
    market("ml", "Winner (draw no bet)", "main", [
      ["1", fx.home, sim.p1 / (sim.p1 + sim.p2)],
      ["2", fx.away, sim.p2 / (sim.p1 + sim.p2)],
    ], false),
  ];
  for (const line of sim.rounds < 10 ? [1.5, 2.5] : [6.5, 8.5, 10.5]) {
    // over: it goes to the judges, or the stoppage comes in a later round than the line
    const over = 1 - sim.pKO + (sim.pKO * (sim.rounds - Math.floor(line))) / sim.rounds;
    out.push(
      market(`ou:${line}`, `Total Rounds ${line}`, "goals", [["over", `Over ${line}`, over], ["under", `Under ${line}`, 1 - over]], false),
    );
  }
  return out;
}

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function poissonMarkets(
  fx: Fixture,
  sim: Extract<Sim, { kind: "poisson" }>,
  score: [number, number],
  clock: Clock,
): Market[] {
  const closed = clock.status === "finished";
  const rem = Math.max(0, 1 - clock.gameMin / clock.total);
  const SIZE = 16;
  const ph = pmf(sim.lh * rem, SIZE);
  const pa = pmf(sim.la * rem, SIZE);
  const football = fx.league.sport === "football";
  const lines = football ? [0.5, 1.5, 2.5, 3.5, 4.5] : [4.5, 5.5, 6.5];
  const hcps = football ? [-1.5, 1.5] : [-1.5, 1.5];

  let p1 = 0, pX = 0, p2 = 0, btts = 0, odd = 0, sum = 0;
  const over = lines.map(() => 0);
  const cover = hcps.map(() => 0);
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE; j++) {
      const p = ph[i] * pa[j];
      const H = score[0] + i;
      const A = score[1] + j;
      sum += p;
      if (H > A) p1 += p;
      else if (H === A) pX += p;
      else p2 += p;
      if (H > 0 && A > 0) btts += p;
      if ((H + A) % 2 === 1) odd += p;
      lines.forEach((l, k) => {
        if (H + A > l) over[k] += p;
      });
      hcps.forEach((h, k) => {
        if (H + h > A) cover[k] += p;
      });
    }
  }
  const n = (x: number) => x / sum;
  p1 = n(p1); pX = n(pX); p2 = n(p2);
  const decisive = Math.max(p1 + p2, 1e-9);

  const out: Market[] = [
    market("1x2", "1X2", "main", [["1", fx.home, p1], ["X", "Draw", pX], ["2", fx.away, p2]], closed),
    market("dc", "Double Chance", "main", [
      ["1X", `${fx.home} or Draw`, p1 + pX],
      ["12", `${fx.home} or ${fx.away}`, p1 + p2],
      ["X2", `Draw or ${fx.away}`, pX + p2],
    ], closed),
    market("dnb", "Draw No Bet", "main", [["1", fx.home, p1 / decisive], ["2", fx.away, p2 / decisive]], closed),
  ];
  lines.forEach((l, k) => {
    const po = n(over[k]);
    out.push(market(`ou:${l}`, `Over/Under ${l}`, "goals", [["over", `Over ${l}`, po], ["under", `Under ${l}`, 1 - po]], closed));
  });
  if (football) {
    const py = n(btts);
    out.push(market("btts", "Both Teams To Score", "goals", [["yes", "Yes", py], ["no", "No", 1 - py]], closed));
  }
  hcps.forEach((h, k) => {
    const pc = n(cover[k]);
    out.push(market(`hcp:${h}`, `Handicap ${signed(h)}`, "handicap", [
      ["1", `${fx.home} (${signed(h)})`, pc],
      ["2", `${fx.away} (${signed(-h)})`, 1 - pc],
    ], closed));
  });
  const po = n(odd);
  out.push(market("oe", "Odd/Even", "other", [["odd", "Odd", po], ["even", "Even", 1 - po]], closed));
  return out;
}

function normalMarkets(
  fx: Fixture,
  sim: Extract<Sim, { kind: "normal" }>,
  score: [number, number],
  clock: Clock,
): Market[] {
  const closed = clock.status === "finished";
  const r = Math.max(1e-4, 1 - clock.gameMin / clock.total);
  const sdr = sim.sd * Math.sqrt(r);
  const sdTr = sim.sdT * Math.sqrt(r);
  const m = score[0] - score[1] + sim.mu * r;
  const t = score[0] + score[1] + sim.muT * r;

  const pHome = phi(m / sdr);
  const out: Market[] = [
    market("ml", "Winner", "main", [["1", fx.home, pHome], ["2", fx.away, 1 - pHome]], closed),
  ];
  const mainH = sim.mu >= 0 ? -(Math.floor(sim.mu) + 0.5) : Math.floor(-sim.mu) + 0.5;
  for (const h of [mainH, mainH - 3, mainH + 3]) {
    const pc = phi((m + h) / sdr);
    out.push(market(`hcp:${h}`, `Handicap ${signed(h)}`, "handicap", [
      ["1", `${fx.home} (${signed(h)})`, pc],
      ["2", `${fx.away} (${signed(-h)})`, 1 - pc],
    ], closed));
  }
  const mainL = Math.floor(sim.muT) + 0.5;
  for (const l of [mainL, mainL - 8, mainL + 8]) {
    const po = 1 - phi((l - t) / sdTr);
    out.push(market(`tot:${l}`, `Total Points ${l}`, "goals", [["over", `Over ${l}`, po], ["under", `Under ${l}`, 1 - po]], closed));
  }
  return out;
}

/** Markets shown in list views, by sport (matched on the id prefix). */
export const SUMMARY: Record<SportId, string[]> = {
  football: ["1x2", "ou:2.5", "ou", "btts", "dc"],
  basketball: ["ml", "hcp", "tot"],
  boxing: ["1x2", "ml", "ou:8.5", "ou"],
  mma: ["1x2", "ml", "ou:2.5", "ou"],
};

/** The markets a list row needs: the first market matching each summary prefix. */
export function summarize(sport: SportId, all: Market[]): Market[] {
  const out: Market[] = [];
  for (const prefix of SUMMARY[sport]) {
    const found = all.find((mk) => mk.id === prefix || mk.id.startsWith(prefix + ":"));
    // one market per type: a preferred line such as ou:2.5 wins over any other ou line
    if (found && !out.some((mk) => mk.id.split(":")[0] === found.id.split(":")[0])) out.push(found);
  }
  return out;
}

/**
 * Options for matches that are not part of the demo schedule (virtual football):
 * `seed` decides the result, `timing` replaces the sport's real-time periods, and
 * `preMatchOnly` closes every market at kick-off.
 */
export interface BuildOptions {
  seed?: number;
  timing?: SportConfig;
  preMatchOnly?: boolean;
}

export function buildEvent(fx: Fixture, now: number, full: boolean, opts: BuildOptions = {}): SportEvent {
  const sport = opts.timing ?? SPORTS[fx.league.sport];
  const sim = simulate(fx, opts.seed);
  let clock = clockAt(sport, fx.startTime, now);
  // a bout stopped early is over at the end of that round
  if (sim.kind === "fight" && clock.status === "live" && clock.gameMin >= sim.endMin) {
    clock = { status: "finished", gameMin: clock.total, total: clock.total, display: "FT" };
  }
  const score = scoreAt(sim, clock);
  const started = clock.status !== "upcoming";
  const preMatchOnly = opts.preMatchOnly || sim.kind === "fight";
  // pre-match-only matches keep their kick-off prices, then lock
  const pricedAt: Clock = preMatchOnly ? { status: "upcoming", gameMin: 0, total: clock.total, display: null } : clock;
  const priced =
    sim.kind === "poisson"
      ? poissonMarkets(fx, sim, preMatchOnly ? [0, 0] : score, pricedAt)
      : sim.kind === "normal"
        ? normalMarkets(fx, sim, preMatchOnly ? [0, 0] : score, pricedAt)
        : fightMarkets(fx, sim);
  const all =
    preMatchOnly && started
      ? priced.map((mk) => ({ ...mk, suspended: true, selections: mk.selections.map((s) => ({ ...s, odds: null })) }))
      : priced;

  const markets = full ? all : summarize(sport.id, all);

  return {
    id: fx.id,
    sport: sport.id,
    leagueId: fx.league.id,
    leagueName: fx.league.name,
    country: fx.league.country,
    home: fx.home,
    away: fx.away,
    startTime: fx.startTime,
    status: clock.status,
    clock: clock.display,
    // a bout has no running score: only the result, once it is over
    score: clock.status === "upcoming" || (sim.kind === "fight" && clock.status !== "finished") ? null : score,
    markets,
    marketCount: all.filter((mk) => !mk.suspended).length,
  };
}

/* ---------- settlement ---------- */

export function settle(marketId: string, selectionId: string, [H, A]: [number, number]): SelectionResult {
  const [type, arg] = marketId.split(":");
  const line = Number(arg);
  const is = (cond: boolean): SelectionResult => (cond ? "won" : "lost");
  switch (type) {
    case "1x2":
      return is(selectionId === (H > A ? "1" : H < A ? "2" : "X"));
    case "dc":
      return is(selectionId === "1X" ? H >= A : selectionId === "12" ? H !== A : H <= A);
    case "dnb":
      return H === A ? "void" : is(selectionId === (H > A ? "1" : "2"));
    case "ml":
      return H === A ? "void" : is(selectionId === (H > A ? "1" : "2"));
    case "ou":
    case "tot":
      return is((selectionId === "over") === H + A > line);
    case "btts":
      return is((selectionId === "yes") === (H > 0 && A > 0));
    case "oe":
      return is((selectionId === "odd") === ((H + A) % 2 === 1));
    case "hcp":
      return is((selectionId === "1") === H + line > A);
    default:
      return "void";
  }
}

/* ---------- public API ---------- */

export interface EventFilter {
  sport?: string;
  league?: string;
  status?: "live" | "upcoming";
}

export function listEvents(now: number, filter: EventFilter = {}): SportEvent[] {
  const today = Math.floor(now / DAY);
  const horizon = now + 2 * DAY;
  const out: SportEvent[] = [];
  for (const league of LEAGUES) {
    if (filter.sport && league.sport !== filter.sport) continue;
    if (filter.league && league.id !== filter.league) continue;
    for (let day = today - 2; day <= today + 2; day++) {
      for (const fx of schedule(league, day)) {
        if (fx.startTime > horizon || fx.startTime < now - 4 * 3_600_000) continue;
        const ev = buildEvent(fx, now, false);
        if (ev.status === "finished") continue;
        if (filter.status && ev.status !== filter.status) continue;
        out.push(ev);
      }
    }
  }
  return out.sort(
    (a, b) =>
      Number(b.status === "live") - Number(a.status === "live") ||
      a.startTime - b.startTime ||
      a.id.localeCompare(b.id),
  );
}

export function getEvent(id: string, now: number): SportEvent | null {
  const fx = findFixture(id, now);
  return fx ? buildEvent(fx, now, true) : null;
}

/** Current price and result of one selection, keyed as eventId|marketId|selectionId. */
export function selectionState(key: string, now: number): SelectionState | null {
  const [eventId, marketId, selectionId] = key.split("|");
  if (!eventId || !marketId || !selectionId) return null;
  const ev = getEvent(eventId, now);
  const sel = ev?.markets.find((mk) => mk.id === marketId)?.selections.find((s) => s.id === selectionId);
  if (!ev || !sel) return null;
  return {
    odds: sel.odds,
    eventStatus: ev.status,
    result: ev.status === "finished" && ev.score ? settle(marketId, selectionId, ev.score) : "pending",
    score: ev.score,
    clock: ev.clock,
    info: {
      home: ev.home,
      away: ev.away,
      leagueName: ev.leagueName,
      marketName: ev.markets.find((mk) => mk.id === marketId)!.name,
      selectionLabel: sel.label,
      startTime: ev.startTime,
    },
  };
}
