import "server-only";

/**
 * Whot — one player against the dealer, played with the customer's cash balance. The stake is
 * taken when the game starts; the whole shuffle is fixed then from the player's provably-fair
 * seed (the same seed, hash and nonce the casino fairness panel shows), so a rotated seed lets
 * the player recompute every card. The game is multi-turn, so its state lives in the database
 * between moves. First to empty their hand wins and is paid 2×(1−edge); a dead-market tie is a
 * push and the stake is returned.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { ApiError } from "./auth";
import { getAccount } from "./account";
import { query, transaction, type Query } from "./db";
import type { Account } from "../types";
import {
  applyPlay,
  applyDraw,
  cards,
  DECK,
  legalPlays,
  runDealer,
  deal,
  SHAPES,
  type Card,
  type Shape,
  type Side,
  type WhotState,
} from "../whot-rules";

const toKobo = (naira: number) => Math.round(naira * 100);
const round2 = (n: number) => Math.round(n * 100) / 100;
const SETTINGS_KEY = "whot:settings";

export interface WhotSettings {
  enabled: boolean;
  /** house edge, percent (0–20) */
  houseEdgePct: number;
  minBet: number;
  maxBet: number;
}

const DEFAULTS: WhotSettings = { enabled: true, houseEdgePct: 3, minBet: 1, maxBet: 500 };

export async function getWhotSettings(): Promise<WhotSettings> {
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [SETTINGS_KEY])).rows[0];
  let s: Partial<WhotSettings> = {};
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

export async function saveWhotSettings(input: unknown): Promise<WhotSettings> {
  const body = (input ?? {}) as Partial<Record<keyof WhotSettings, unknown>>;
  const edge = Number(body.houseEdgePct);
  if (!Number.isFinite(edge) || edge < 0 || edge > 20) throw new ApiError(400, "House edge must be between 0 and 20 percent.");
  const minBet = Math.max(1, Math.floor(Number(body.minBet) || DEFAULTS.minBet));
  const maxBet = Math.floor(Number(body.maxBet) || DEFAULTS.maxBet);
  if (maxBet < minBet) throw new ApiError(400, "Maximum bet must be at least the minimum bet.");
  const next: WhotSettings = { enabled: body.enabled === true, houseEdgePct: edge, minBet, maxBet };
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [SETTINGS_KEY, Date.now(), JSON.stringify(next)],
  );
  return next;
}

/* ---------- provably-fair float stream (shares the casino seed) ---------- */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** An endless stream of uniform floats from one seed trio, via HMAC with a block counter. */
function floatStream(serverSeed: string, clientSeed: string, nonce: number): () => number {
  let block = 0;
  let words: number[] = [];
  let at = 0;
  return () => {
    if (at >= words.length) {
      const digest = createHmac("sha256", serverSeed).update(`${clientSeed}:${nonce}:${block++}`).digest();
      words = [];
      for (let i = 0; i < 8; i++) words.push(digest.readUInt32BE(i * 4) / 0x1_0000_0000);
      at = 0;
    }
    return words[at++];
  };
}

async function seedRow(q: Query, userId: string): Promise<{ serverSeed: string; clientSeed: string; nonce: number }> {
  const row = (await q("SELECT server_seed, client_seed, nonce FROM casino_seeds WHERE user_id = $1 FOR UPDATE", [userId])).rows[0];
  if (row) return { serverSeed: row.server_seed, clientSeed: row.client_seed ?? "", nonce: Number(row.nonce) };
  const serverSeed = randomBytes(32).toString("hex");
  await q("INSERT INTO casino_seeds (user_id, server_seed, client_seed, nonce) VALUES ($1, $2, '', 0)", [userId, serverSeed]);
  return { serverSeed, clientSeed: "", nonce: 0 };
}

/* ---------- views ---------- */

export type WhotStatus = "playing" | "won" | "lost" | "push";

export interface WhotView {
  gameId: string;
  status: WhotStatus;
  stake: number;
  payout: number;
  multiplier: number;
  you: Card[];
  dealerCount: number;
  top: Card;
  call: Shape | null;
  pending: number;
  pendingKind: string;
  turn: Side;
  drawCount: number;
  legal: number[];
  canDraw: boolean;
  log: string[];
  nonce: number;
  serverSeedHash: string;
  account: Account | null;
}

interface GameRow {
  id: string;
  status: WhotStatus;
  stake_kobo: string | number;
  payout_kobo: string | number;
  multiplier: number;
  server_seed_hash: string;
  nonce: string | number;
  state: string;
}

function view(row: GameRow, st: WhotState, account: Account | null): WhotView {
  const playing = row.status === "playing";
  return {
    gameId: row.id,
    status: row.status,
    stake: Number(row.stake_kobo) / 100,
    payout: Number(row.payout_kobo) / 100,
    multiplier: row.multiplier,
    you: cards(st.hands.player),
    dealerCount: st.hands.dealer.length,
    top: DECK[st.pile[st.pile.length - 1]],
    call: st.call,
    pending: st.pending,
    pendingKind: st.pendingKind,
    turn: st.turn,
    drawCount: st.draw.length,
    legal: playing && st.turn === "player" ? legalPlays(st, "player") : [],
    canDraw: playing && st.turn === "player",
    log: st.log.slice(-6),
    nonce: Number(row.nonce),
    serverSeedHash: row.server_seed_hash,
    account,
  };
}

/* ---------- game lifecycle ---------- */

/** The player's unfinished game, if any, so a refresh resumes it. */
export async function activeGame(userId: string): Promise<WhotView | null> {
  const row = (
    await query("SELECT * FROM whot_games WHERE user_id = $1 AND status = 'playing' ORDER BY created_at DESC LIMIT 1", [userId])
  ).rows[0] as GameRow | undefined;
  if (!row) return null;
  return view(row, JSON.parse(row.state) as WhotState, null);
}

/** Start a new game: take the stake, deal from the provably-fair seed, store the state. */
export async function startGame(userId: string, stakeInput: unknown): Promise<WhotView> {
  const settings = await getWhotSettings();
  if (!settings.enabled) throw new ApiError(403, "Whot is closed right now.");
  const stake = Number(stakeInput);
  if (!Number.isFinite(stake) || stake < settings.minBet) throw new ApiError(400, `Minimum bet is $${settings.minBet}.`);
  if (stake > settings.maxBet) throw new ApiError(400, `Maximum bet is $${settings.maxBet}.`);
  const stakeKobo = toKobo(stake);
  const multiplier = round2(2 * (1 - settings.houseEdgePct / 100));

  const row = await transaction(async (q) => {
    const open = (await q("SELECT id FROM whot_games WHERE user_id = $1 AND status = 'playing' LIMIT 1", [userId])).rows[0];
    if (open) throw new ApiError(409, "Finish your current Whot game first.");
    const user = (await q("SELECT balance_kobo, blocked FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(401, "Please log in.");
    if (user.blocked) throw new ApiError(403, "This account is suspended.");
    if (Number(user.balance_kobo) < stakeKobo) throw new ApiError(400, "Not enough balance. Add funds in your wallet.");

    const seed = await seedRow(q, userId);
    const st = deal(floatStream(seed.serverSeed, seed.clientSeed, seed.nonce));
    const id = randomBytes(12).toString("hex");
    const now = Date.now();
    const hash = sha256(seed.serverSeed);

    // almost always 'playing', but the dealer could, in theory, win during the opening deal
    let status: WhotStatus = "playing";
    let payoutKobo = 0;
    if (st.done) {
      if (st.result === "player") {
        status = "won";
        payoutKobo = Math.floor(stakeKobo * multiplier);
      } else if (st.result === "push") {
        status = "push";
        payoutKobo = stakeKobo;
      } else status = "lost";
    }

    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [stakeKobo, userId]);
    await q(
      "INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'stake', $3, 'Casino Whot', 'cash')",
      [userId, now, -stakeKobo],
    );
    await q("UPDATE casino_seeds SET nonce = nonce + 1 WHERE user_id = $1", [userId]);
    if (payoutKobo > 0) {
      await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payoutKobo, userId]);
      await q(
        "INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'payout', $3, $4, 'cash')",
        [userId, Date.now(), payoutKobo, status === "push" ? "Casino Whot refund" : "Casino Whot win"],
      );
    }
    await q(
      `INSERT INTO whot_games (id, user_id, status, stake_kobo, payout_kobo, multiplier, server_seed_hash, client_seed, nonce, state, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
      [id, userId, status, stakeKobo, payoutKobo, multiplier, hash, seed.clientSeed, seed.nonce, JSON.stringify(st), now],
    );
    return { id, status, stake_kobo: stakeKobo, payout_kobo: payoutKobo, multiplier, server_seed_hash: hash, nonce: seed.nonce, state: JSON.stringify(st) };
  });

  return view(row, JSON.parse(row.state) as WhotState, await getAccount(userId));
}

export type WhotAction = { kind: "play"; card: number; call?: Shape } | { kind: "draw" } | { kind: "resign" };

/** Make the player's move, let the dealer answer, and settle if the game ends. */
export async function move(userId: string, gameId: unknown, action: WhotAction): Promise<WhotView> {
  const id = String(gameId ?? "");
  const out = await transaction(async (q) => {
    const row = (await q("SELECT * FROM whot_games WHERE id = $1 AND user_id = $2 FOR UPDATE", [id, userId])).rows[0] as GameRow | undefined;
    if (!row) throw new ApiError(404, "Game not found.");
    if (row.status !== "playing") throw new ApiError(409, "This game is already over.");
    const st = JSON.parse(row.state) as WhotState;

    if (action.kind === "resign") {
      st.done = true;
      st.result = "dealer";
      st.log.push("player resigned");
    } else {
      if (st.turn !== "player") throw new ApiError(409, "It is not your turn.");
      if (action.kind === "play") {
        const call = action.call && SHAPES.includes(action.call) ? action.call : undefined;
        try {
          applyPlay(st, "player", Number(action.card), call);
        } catch {
          throw new ApiError(400, "You can't play that card.");
        }
      } else {
        applyDraw(st, "player");
      }
      if (!st.done) runDealer(st);
    }

    let status: WhotStatus = "playing";
    let payoutKobo = 0;
    if (st.done) {
      if (st.result === "player") {
        status = "won";
        payoutKobo = Math.floor(Number(row.stake_kobo) * row.multiplier);
      } else if (st.result === "push") {
        status = "push";
        payoutKobo = Number(row.stake_kobo);
      } else {
        status = "lost";
      }
      if (payoutKobo > 0) {
        await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payoutKobo, userId]);
        await q(
          "INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, 'payout', $3, $4, 'cash')",
          [userId, Date.now(), payoutKobo, status === "push" ? "Casino Whot refund" : "Casino Whot win"],
        );
      }
    }
    await q("UPDATE whot_games SET status = $1, payout_kobo = $2, state = $3, updated_at = $4 WHERE id = $5", [
      status,
      payoutKobo,
      JSON.stringify(st),
      Date.now(),
      id,
    ]);
    return { row: { ...row, status, payout_kobo: payoutKobo }, st };
  });

  return view(out.row, out.st, await getAccount(userId));
}
