import "server-only";

/**
 * Casino: original, in-house, provably-fair instant games played against the house, using
 * the customer's cash balance. Every outcome is decided here on the server — the browser is
 * never trusted — inside one database transaction that debits the stake and credits any win.
 *
 * Provably fair: each player has a secret server seed; its SHA-256 hash is shown up front.
 * Each bet mixes the server seed, the player's client seed and a counter (nonce) through
 * HMAC-SHA256 to produce the result. The player can rotate the seed to reveal the old one
 * and recompute every past result against the hash they were shown.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { ApiError } from "./auth";
import { query, transaction, type Query } from "./db";
import { getAccount } from "./account";
import type { Account } from "../types";

const toKobo = (naira: number) => Math.round(naira * 100);
const SETTINGS_KEY = "casino:settings";

export interface CasinoSettings {
  enabled: boolean;
  /** house edge, percent (0–20) */
  houseEdgePct: number;
  /** smallest and largest stake, in dollars */
  minBet: number;
  maxBet: number;
}

const DEFAULTS: CasinoSettings = { enabled: true, houseEdgePct: 2, minBet: 1, maxBet: 500 };

export async function getCasinoSettings(): Promise<CasinoSettings> {
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [SETTINGS_KEY])).rows[0];
  let s: Partial<CasinoSettings> = {};
  try {
    s = row?.info ? JSON.parse(row.info) : {};
  } catch {}
  const num = (v: unknown, def: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : def;
  };
  return {
    enabled: s.enabled !== false,
    houseEdgePct: num(s.houseEdgePct, DEFAULTS.houseEdgePct, 0, 20),
    minBet: num(s.minBet, DEFAULTS.minBet, 1, 1000),
    maxBet: num(s.maxBet, DEFAULTS.maxBet, 1, 1_000_000),
  };
}

export async function saveCasinoSettings(input: unknown): Promise<CasinoSettings> {
  const body = (input ?? {}) as Partial<Record<keyof CasinoSettings, unknown>>;
  const edge = Number(body.houseEdgePct);
  if (!Number.isFinite(edge) || edge < 0 || edge > 20) throw new ApiError(400, "House edge must be between 0 and 20 percent.");
  const minBet = Math.max(1, Math.floor(Number(body.minBet) || DEFAULTS.minBet));
  const maxBet = Math.floor(Number(body.maxBet) || DEFAULTS.maxBet);
  if (maxBet < minBet) throw new ApiError(400, "Maximum bet must be at least the minimum bet.");
  const next: CasinoSettings = { enabled: body.enabled === true, houseEdgePct: edge, minBet, maxBet };
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [SETTINGS_KEY, Date.now(), JSON.stringify(next)],
  );
  return next;
}

/* ---------- provably-fair randomness ---------- */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** A uniform float in [0, 1) from the seed trio. */
function floatFrom(serverSeed: string, clientSeed: string, nonce: number): number {
  const digest = createHmac("sha256", serverSeed).update(`${clientSeed}:${nonce}`).digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

async function seedRow(q: Query, userId: string): Promise<{ serverSeed: string; clientSeed: string; nonce: number }> {
  const row = (await q("SELECT server_seed, client_seed, nonce FROM casino_seeds WHERE user_id = $1 FOR UPDATE", [userId])).rows[0];
  if (row) return { serverSeed: row.server_seed, clientSeed: row.client_seed ?? "", nonce: Number(row.nonce) };
  const serverSeed = randomBytes(32).toString("hex");
  await q("INSERT INTO casino_seeds (user_id, server_seed, client_seed, nonce) VALUES ($1, $2, '', 0)", [userId, serverSeed]);
  return { serverSeed, clientSeed: "", nonce: 0 };
}

/** The hash the player checks results against, plus the current counter. */
export async function casinoFairness(userId: string): Promise<{ serverSeedHash: string; clientSeed: string; nonce: number }> {
  const { serverSeed, clientSeed, nonce } = await seedRow(query, userId);
  return { serverSeedHash: sha256(serverSeed), clientSeed, nonce };
}

/** Rotate the server seed: reveal the old one (to verify past bets) and start a fresh hash. */
export async function rotateSeed(userId: string, newClientSeed: unknown): Promise<{ oldServerSeed: string; serverSeedHash: string; nonce: number }> {
  const client = String(newClientSeed ?? "").slice(0, 64);
  return transaction(async (q) => {
    const { serverSeed } = await seedRow(q, userId);
    const next = randomBytes(32).toString("hex");
    await q("UPDATE casino_seeds SET server_seed = $1, client_seed = $2, nonce = 0 WHERE user_id = $3", [next, client, userId]);
    return { oldServerSeed: serverSeed, serverSeedHash: sha256(next), nonce: 0 };
  });
}

/* ---------- games ---------- */

export type CasinoGame = "dice" | "limbo";

export interface PlayResult {
  game: CasinoGame;
  win: boolean;
  /** the won multiplier (0 if lost) */
  multiplier: number;
  stake: number;
  payout: number;
  /** dice: the 0–100 roll; limbo: the crash multiplier */
  roll: number;
  target: number;
  nonce: number;
  serverSeedHash: string;
  account: Account | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Resolve one game from a uniform float. Returns the win multiplier and the shown number. */
function resolve(game: CasinoGame, params: Record<string, unknown>, float: number, edge: number): { win: boolean; multiplier: number; roll: number; target: number } {
  if (game === "dice") {
    const over = params.over === true;
    const target = Math.min(98, Math.max(2, Math.floor(Number(params.target))));
    if (!Number.isFinite(target)) throw new ApiError(400, "Pick a target between 2 and 98.");
    const roll = round2(float * 100);
    const chance = over ? (100 - target) / 100 : target / 100;
    const win = over ? roll > target : roll < target;
    const multiplier = round2((1 - edge) / chance);
    return { win, multiplier, roll, target };
  }
  // limbo: pick a target multiplier; the round draws a crash point; win if it reaches the target
  const target = round2(Math.min(1000, Math.max(1.01, Number(params.target))));
  if (!Number.isFinite(target)) throw new ApiError(400, "Pick a target multiplier of at least 1.01.");
  const crash = Math.max(1, Math.floor(((1 - edge) / (1 - float)) * 100) / 100);
  const win = crash >= target;
  return { win, multiplier: win ? target : 0, roll: crash, target };
}

/** Play one round. Debits the stake and credits any win atomically, and records both in the wallet. */
export async function play(userId: string, input: { game: unknown; stake: unknown; params?: unknown }): Promise<PlayResult> {
  const settings = await getCasinoSettings();
  if (!settings.enabled) throw new ApiError(403, "The casino is closed right now.");
  const game = input.game === "limbo" ? "limbo" : input.game === "dice" ? "dice" : null;
  if (!game) throw new ApiError(400, "Unknown game.");
  const stake = Number(input.stake);
  if (!Number.isFinite(stake) || stake < settings.minBet) throw new ApiError(400, `Minimum bet is $${settings.minBet}.`);
  if (stake > settings.maxBet) throw new ApiError(400, `Maximum bet is $${settings.maxBet}.`);
  const stakeKobo = toKobo(stake);
  const params = (input.params ?? {}) as Record<string, unknown>;
  const edge = settings.houseEdgePct / 100;

  const outcome = await transaction(async (q) => {
    const user = (await q("SELECT balance_kobo, blocked FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(401, "Please log in.");
    if (user.blocked) throw new ApiError(403, "This account is suspended.");
    if (Number(user.balance_kobo) < stakeKobo) throw new ApiError(400, "Not enough balance. Add funds in your wallet.");

    const seed = await seedRow(q, userId);
    const float = floatFrom(seed.serverSeed, seed.clientSeed, seed.nonce);
    const r = resolve(game, params, float, edge);
    const payoutKobo = r.win ? Math.floor(stakeKobo * r.multiplier) : 0;
    const label = game === "dice" ? "Dice" : "Limbo";

    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [stakeKobo, userId]);
    await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'stake', $3, $4, 'cash')", [userId, Date.now(), -stakeKobo, `Casino ${label}`]);
    if (payoutKobo > 0) {
      await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payoutKobo, userId]);
      await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'payout', $3, $4, 'cash')", [userId, Date.now(), payoutKobo, `Casino ${label} win`]);
    }
    await q("UPDATE casino_seeds SET nonce = nonce + 1 WHERE user_id = $1", [userId]);
    return { r, payoutKobo, serverSeedHash: sha256(seed.serverSeed), nonce: seed.nonce };
  });

  return {
    game,
    win: outcome.r.win,
    multiplier: outcome.r.multiplier,
    stake,
    payout: outcome.payoutKobo / 100,
    roll: outcome.r.roll,
    target: outcome.r.target,
    nonce: outcome.nonce,
    serverSeedHash: outcome.serverSeedHash,
    account: await getAccount(userId),
  };
}

/** Back-office stats: what the casino has staked, paid and kept. */
export async function casinoStats(): Promise<{ bets: number; staked: number; paid: number; profit: number }> {
  const row = (
    await query(
      `SELECT
         COUNT(*) FILTER (WHERE type = 'stake' AND note LIKE 'Casino %') AS bets,
         COALESCE(-SUM(amount_kobo) FILTER (WHERE type = 'stake' AND note LIKE 'Casino %'), 0) AS staked,
         COALESCE(SUM(amount_kobo) FILTER (WHERE type = 'payout' AND note LIKE 'Casino %'), 0) AS paid
       FROM transactions`,
    )
  ).rows[0];
  const staked = Number(row.staked) / 100;
  const paid = Number(row.paid) / 100;
  return { bets: Number(row.bets), staked, paid, profit: round2(staked - paid) };
}
