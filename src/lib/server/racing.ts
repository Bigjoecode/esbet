import "server-only";

/**
 * Virtual horse racing: a new race on a fixed timer, around the clock. Bettors back a
 * runner to win at fixed odds; betting closes when the race goes off; the race then runs
 * for about half a minute and pays out.
 *
 * Like virtual football, the field and odds for a race are public (anyone can recompute
 * them from the race number), but the result comes from a secret kept in the database, so
 * it cannot be worked out from this code ahead of time. Any server can show or settle any
 * race, past or future, without storing the races themselves.
 */
import { randomBytes, createHmac } from "node:crypto";
import { hash, rng } from "../engine";
import { ApiError } from "./auth";
import { query, transaction } from "./db";

const toKobo = (naira: number) => Math.round(naira * 100);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A new race goes off every 2.5 minutes and runs for ~32 seconds. */
export const RACE_CYCLE_MS = 150_000;
export const RACE_RUN_MS = 32_000;

export const offAt = (race: number) => race * RACE_CYCLE_MS;
export const finishAt = (race: number) => offAt(race) + RACE_RUN_MS;
/** The next race still open for betting. */
export const nextRace = (now: number) => Math.floor(now / RACE_CYCLE_MS) + 1;

const HORSES = [
  "Thunderbolt", "Silver Arrow", "Night Comet", "Golden Blaze", "Desert Wind",
  "Iron Duke", "Lucky Strike", "Midnight Run", "Storm Chaser", "Royal Flush",
  "Red Baron", "Shadow Dancer", "Blue Streak", "Fire Fox", "Diamond Jack", "Wild Spirit",
];

const SETTINGS_KEY = "racing:settings";

export interface RacingSettings {
  enabled: boolean;
  /** overround / house margin, percent */
  marginPct: number;
  /** runners per race */
  field: number;
  minBet: number;
  maxBet: number;
}
const DEFAULTS: RacingSettings = { enabled: true, marginPct: 6, field: 8, minBet: 1, maxBet: 500 };

export async function getRacingSettings(): Promise<RacingSettings> {
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [SETTINGS_KEY])).rows[0];
  let s: Partial<RacingSettings> = {};
  try {
    s = row?.info ? JSON.parse(row.info) : {};
  } catch {}
  const num = (v: unknown, def: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : def;
  };
  return {
    enabled: s.enabled !== false,
    marginPct: num(s.marginPct, DEFAULTS.marginPct, 0, 30),
    field: Math.round(num(s.field, DEFAULTS.field, 6, 12)),
    minBet: num(s.minBet, DEFAULTS.minBet, 1, 1000),
    maxBet: num(s.maxBet, DEFAULTS.maxBet, 1, 1_000_000),
  };
}

export async function saveRacingSettings(input: unknown): Promise<RacingSettings> {
  const body = (input ?? {}) as Partial<Record<keyof RacingSettings, unknown>>;
  const margin = Number(body.marginPct);
  if (!Number.isFinite(margin) || margin < 0 || margin > 30) throw new ApiError(400, "Margin must be between 0 and 30 percent.");
  const field = Math.round(Number(body.field) || DEFAULTS.field);
  if (field < 6 || field > 12) throw new ApiError(400, "Field must be between 6 and 12 runners.");
  const minBet = Math.max(1, Math.floor(Number(body.minBet) || DEFAULTS.minBet));
  const maxBet = Math.floor(Number(body.maxBet) || DEFAULTS.maxBet);
  if (maxBet < minBet) throw new ApiError(400, "Maximum bet must be at least the minimum bet.");
  const next: RacingSettings = { enabled: body.enabled === true, marginPct: margin, field, minBet, maxBet };
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [SETTINGS_KEY, Date.now(), JSON.stringify(next)],
  );
  return next;
}

let secret: string | null = null;
async function getSecret(): Promise<string> {
  if (secret) return secret;
  await query("INSERT INTO feed_sync (key, info) VALUES ('racing:secret', $1) ON CONFLICT (key) DO NOTHING", [randomBytes(32).toString("hex")]);
  secret = (await query("SELECT info FROM feed_sync WHERE key = 'racing:secret'")).rows[0].info as string;
  return secret;
}

export interface Runner {
  i: number;
  name: string;
  odds: number;
  strength: number;
}

/** The field and fixed odds for a race. Public and derived only from the race number. */
export function raceField(race: number, settings: RacingSettings): Runner[] {
  const r = rng(hash(`race-draw:${race}`));
  const names = [...HORSES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const chosen = names.slice(0, settings.field);
  const strengths = chosen.map(() => 0.6 + r() * 1.1);
  const total = strengths.reduce((a, b) => a + b, 0);
  const edge = settings.marginPct / 100;
  return chosen.map((name, i) => {
    const prob = strengths[i] / total;
    return { i, name, strength: strengths[i], odds: Math.max(1.01, round2((1 / prob) * (1 - edge))) };
  });
}

/** The finishing order of a race, decided by the secret. Index 0 is the winner. */
function finishingOrder(race: number, runners: Runner[], secretKey: string): number[] {
  const seed = parseInt(createHmac("sha256", secretKey).update(`race-result:${race}`).digest("hex").slice(0, 8), 16);
  const r = rng(seed);
  const pool = runners.map((x) => ({ i: x.i, w: x.strength }));
  const order: number[] = [];
  while (pool.length) {
    let x = r() * pool.reduce((a, b) => a + b.w, 0);
    let k = 0;
    while (k < pool.length - 1 && (x -= pool[k].w) > 0) k++;
    order.push(pool[k].i);
    pool.splice(k, 1);
  }
  return order;
}

export async function raceWinner(race: number, settings: RacingSettings): Promise<number> {
  return finishingOrder(race, raceField(race, settings), await getSecret())[0];
}

/* ---------- betting ---------- */

export async function placeRaceBet(userId: string, input: { race: unknown; runner: unknown; stake: unknown }) {
  const settings = await getRacingSettings();
  if (!settings.enabled) throw new ApiError(403, "Racing is closed right now.");
  const race = Math.floor(Number(input.race));
  const runnerIdx = Math.floor(Number(input.runner));
  const stake = Number(input.stake);
  if (!Number.isInteger(race) || offAt(race) <= Date.now()) throw new ApiError(400, "Betting on that race has closed. Pick the next race.");
  const runners = raceField(race, settings);
  const runner = runners[runnerIdx];
  if (!runner) throw new ApiError(400, "Pick a runner in this race.");
  if (!Number.isFinite(stake) || stake < settings.minBet) throw new ApiError(400, `Minimum bet is $${settings.minBet}.`);
  if (stake > settings.maxBet) throw new ApiError(400, `Maximum bet is $${settings.maxBet}.`);
  const stakeKobo = toKobo(stake);

  return transaction(async (q) => {
    const user = (await q("SELECT balance_kobo, blocked FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(401, "Please log in.");
    if (user.blocked) throw new ApiError(403, "This account is suspended.");
    if (Number(user.balance_kobo) < stakeKobo) throw new ApiError(400, "Not enough balance. Add funds in your wallet.");
    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [stakeKobo, userId]);
    await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'stake', $3, $4, 'cash')", [userId, Date.now(), -stakeKobo, `Racing: ${runner.name}`]);
    const id = `r-${race}-${randomBytes(4).toString("hex")}`;
    await q(
      "INSERT INTO race_bets (id, user_id, race, runner, runner_name, stake_kobo, odds, status, placed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8)",
      [id, userId, race, runnerIdx, runner.name, stakeKobo, runner.odds, Date.now()],
    );
    return { id, race, runner: runnerIdx, runnerName: runner.name, stake, odds: runner.odds };
  });
}

export interface RaceBetResult {
  id: string;
  race: number;
  runnerName: string;
  stake: number;
  odds: number;
  status: "won" | "lost";
  payout: number;
}

/**
 * Settle finished races. With a userId, settles just that customer's bets and returns them
 * (for immediate feedback); without one, settles everyone's — for the background cron.
 */
export async function settleRaceBets(userId?: string): Promise<RaceBetResult[]> {
  const now = Date.now();
  const settings = await getRacingSettings();
  const due = await query(
    `SELECT id, user_id, race, runner, runner_name, stake_kobo, odds FROM race_bets
     WHERE status = 'open' AND race <= $1 ${userId ? "AND user_id = $2" : ""}
     ORDER BY race LIMIT 500`,
    userId ? [Math.floor(now / RACE_CYCLE_MS), userId] : [Math.floor(now / RACE_CYCLE_MS)],
  );
  const winners = new Map<number, number>();
  const settled: RaceBetResult[] = [];
  for (const b of due.rows) {
    const race = Number(b.race);
    if (finishAt(race) > now) continue; // race not finished yet
    if (!winners.has(race)) winners.set(race, await raceWinner(race, settings));
    const won = winners.get(race) === Number(b.runner);
    const payoutKobo = won ? Math.floor(Number(b.stake_kobo) * Number(b.odds)) : 0;
    await transaction(async (q) => {
      const claim = await q("UPDATE race_bets SET status = $1, settled_at = $2 WHERE id = $3 AND status = 'open' RETURNING id", [won ? "won" : "lost", now, b.id]);
      if (claim.rows.length === 0) return; // another worker settled it
      if (payoutKobo > 0) {
        await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payoutKobo, b.user_id]);
        await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'payout', $3, $4, 'cash')", [b.user_id, now, payoutKobo, `Racing win: ${b.runner_name}`]);
      }
      settled.push({ id: b.id, race, runnerName: b.runner_name, stake: Number(b.stake_kobo) / 100, odds: Number(b.odds), status: won ? "won" : "lost", payout: payoutKobo / 100 });
    });
  }
  return settled;
}

/* ---------- page state ---------- */

export async function racingState(userId: string | null) {
  if (userId) await settleRaceBets(userId).catch(() => {});
  const settings = await getRacingSettings();
  const now = Date.now();
  const upcoming = nextRace(now);
  const running = upcoming - 1; // the race currently off (may be running or just finished)

  const card = (race: number) => ({ race, offAt: offAt(race), finishAt: finishAt(race), runners: raceField(race, settings).map(({ i, name, odds }) => ({ i, name, odds })) });

  const secretKey = await getSecret();
  // the finishing order is revealed once a race is off (betting is closed), so the race can be watched
  const revealOf = (race: number) => {
    const runners = raceField(race, settings);
    const order = finishingOrder(race, runners, secretKey);
    return { race, offAt: offAt(race), finishAt: finishAt(race), runners: runners.map(({ i, name, odds }) => ({ i, name, odds })), order, top3: order.slice(0, 3).map((i) => runners[i].name) };
  };

  const myBets = userId
    ? (
        await query(
          "SELECT id, race, runner_name, stake_kobo, odds, status FROM race_bets WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 12",
          [userId],
        )
      ).rows.map((b) => ({ id: b.id, race: Number(b.race), runnerName: b.runner_name, stake: Number(b.stake_kobo) / 100, odds: Number(b.odds), status: b.status as string }))
    : [];

  return {
    enabled: settings.enabled,
    minBet: settings.minBet,
    maxBet: settings.maxBet,
    now,
    next: [card(upcoming), card(upcoming + 1), card(upcoming + 2)],
    running: running >= 0 && now < finishAt(running) ? revealOf(running) : null,
    results: [running, running - 1, running - 2].filter((r) => r >= 0 && now >= finishAt(r)).map(revealOf),
    myBets,
  };
}

/** Back-office stats for racing. */
export async function racingStats(): Promise<{ bets: number; staked: number; paid: number; profit: number }> {
  const row = (
    await query(
      `SELECT
         COUNT(*) FILTER (WHERE type = 'stake' AND note LIKE 'Racing:%') AS bets,
         COALESCE(-SUM(amount_kobo) FILTER (WHERE type = 'stake' AND note LIKE 'Racing:%'), 0) AS staked,
         COALESCE(SUM(amount_kobo) FILTER (WHERE type = 'payout' AND note LIKE 'Racing win:%'), 0) AS paid
       FROM transactions`,
    )
  ).rows[0];
  const staked = Number(row.staked) / 100;
  const paid = Number(row.paid) / 100;
  return { bets: Number(row.bets), staked, paid, profit: round2(staked - paid) };
}
