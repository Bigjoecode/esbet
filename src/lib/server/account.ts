import "server-only";

import { randomUUID } from "node:crypto";
import { cashoutValue, resolveBet, slipTotals } from "../betting";
import { LIMITS } from "../format";
import { selectionStates } from "../odds";
import type { Account, Bet, SlipSelection, Transaction } from "../types";
import { ApiError, isAdminPhone } from "./auth";
import { query, transaction, type Query, type Row } from "./db";
import { emailMode } from "./email";
import { paymentsMode } from "./mode";
import { reconcilePayments } from "./payments";

/** Money is stored as whole kobo and exposed to the client as naira. */
const toKobo = (naira: number) => Math.round(naira * 100);
const toNaira = (kobo: unknown) => Number(kobo) / 100;

function betFromRow(row: Row): Bet {
  return {
    id: row.id,
    placedAt: Number(row.placed_at),
    stake: toNaira(row.stake_kobo),
    totalOdds: Number(row.total_odds),
    bonusPct: Number(row.bonus_pct),
    potentialWin: toNaira(row.potential_win_kobo),
    selections: typeof row.selections === "string" ? JSON.parse(row.selections) : row.selections,
    status: row.status,
    payout: toNaira(row.payout_kobo),
    settledAt: row.settled_at === null ? undefined : Number(row.settled_at),
  };
}

export async function addTransaction(q: Query, userId: string, type: Transaction["type"], kobo: number, note: string) {
  await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note) VALUES ($1, $2, $3, $4, $5)", [
    userId,
    Date.now(),
    type,
    kobo,
    note,
  ]);
}

/** Settle any of the user's open bets whose matches have finished, crediting winnings. */
export async function settleOpenBets(userId: string) {
  const open = await query("SELECT * FROM bets WHERE user_id = $1 AND status = 'open'", [userId]);
  if (open.rows.length === 0) return;

  // Look results up before the transaction: the lookup may refresh the feed, which
  // uses its own connection, and nothing slow should run while the account is locked.
  const now = Date.now();
  const pending = (open.rows as Row[]).flatMap((row) =>
    betFromRow(row).selections.filter((s) => s.result === "pending").map((s) => s.key),
  );
  const current = await selectionStates([...new Set(pending)], now);

  await transaction(async (q) => {
    // lock the account so two requests cannot settle the same bet twice
    await q("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const rows = await q("SELECT * FROM bets WHERE user_id = $1 AND status = 'open'", [userId]);
    for (const row of rows.rows) {
      const bet = betFromRow(row);
      // a bet placed since the lookup has no entry yet; it is settled on a later request
      const states = Object.fromEntries(
        bet.selections.filter((s) => s.result === "pending" && s.key in current).map((s) => [s.key, current[s.key]]),
      );
      const outcome = resolveBet(bet, states);
      if (!outcome) continue;

      const decided = outcome.status !== "open";
      await q("UPDATE bets SET selections = $1::jsonb, status = $2, payout_kobo = $3, settled_at = $4 WHERE id = $5", [
        JSON.stringify(outcome.selections),
        outcome.status,
        toKobo(outcome.payout),
        decided ? now : null,
        bet.id,
      ]);
      if (outcome.payout > 0) {
        await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [toKobo(outcome.payout), userId]);
        await addTransaction(
          q,
          userId,
          outcome.status === "won" ? "payout" : "refund",
          toKobo(outcome.payout),
          `Bet ${bet.id} ${outcome.status === "won" ? "won" : "void"}`,
        );
      }
    }
  });
}

/** Everything the client shows for a signed-in user. Settles finished bets first. */
export async function getAccount(userId: string): Promise<Account | null> {
  await settleOpenBets(userId);
  await reconcilePayments(userId);
  const [user, bets, txns] = await Promise.all([
    query("SELECT id, name, phone, email, email_verified, balance_kobo FROM users WHERE id = $1", [userId]),
    query("SELECT * FROM bets WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 100", [userId]),
    query("SELECT * FROM transactions WHERE user_id = $1 ORDER BY id DESC LIMIT 100", [userId]),
  ]);
  const u = user.rows[0];
  if (!u) return null;
  return {
    user: { id: u.id, name: u.name, phone: u.phone, email: u.email ?? null, emailVerified: Boolean(u.email_verified) },
    emailOn: emailMode() !== "off",
    paymentsMode: paymentsMode(),
    isAdmin: isAdminPhone(u.phone),
    balance: toNaira(u.balance_kobo),
    bets: bets.rows.map(betFromRow),
    txns: txns.rows.map((t) => ({
      id: String(t.id),
      at: Number(t.at),
      type: t.type,
      amount: toNaira(t.amount_kobo),
      note: t.note,
    })),
  };
}

/** Validate a bet against current prices, take the stake and store the bet, all in one transaction. */
export async function placeBet(userId: string, input: { stake: unknown; selections: unknown }) {
  const stake = Number(input.stake);
  const picks = Array.isArray(input.selections) ? (input.selections as { key?: unknown; odds?: unknown }[]) : [];

  if (!Number.isInteger(stake) || stake < LIMITS.minStake || stake > LIMITS.maxStake) {
    throw new ApiError(400, `Stake must be a whole amount between ₦${LIMITS.minStake} and ₦${LIMITS.maxStake}.`);
  }
  if (picks.length === 0 || picks.length > LIMITS.maxSelections) {
    throw new ApiError(400, `A bet needs between 1 and ${LIMITS.maxSelections} selections.`);
  }

  const now = Date.now();
  const events = new Set<string>();
  const changes: Record<string, number | null> = {};
  const selections: SlipSelection[] = [];

  const keys = picks.map((pick) => (typeof pick.key === "string" ? pick.key : ""));
  const states = await selectionStates(keys, now);
  for (const [i, pick] of picks.entries()) {
    const key = keys[i];
    const state = states[key];
    if (!state) throw new ApiError(400, "A selection no longer exists. Remove it and try again.");

    const [eventId, marketId, selectionId] = key.split("|");
    if (events.has(eventId)) throw new ApiError(400, "Only one selection per match is allowed.");
    events.add(eventId);

    // real-feed and virtual matches close at kick-off; only simulated matches take bets in play
    const shut = state.eventStatus === "finished" || (state.eventStatus === "live" && /^[xv]-/.test(eventId));
    if (shut || state.odds === null) changes[key] = null;
    else if (state.odds !== Number(pick.odds)) changes[key] = state.odds;
    else {
      // labels come from the odds engine, never from the client
      selections.push({
        key,
        eventId,
        marketId,
        selectionId,
        ...state.info,
        odds: state.odds,
        live: state.eventStatus === "live",
        result: "pending",
      });
    }
  }
  if (Object.keys(changes).length > 0) throw new ApiError(409, "Odds changed.", { changes });

  const { totalOdds, bonus, potentialWin } = slipTotals(selections, stake);
  const id = "ES" + randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();

  await transaction(async (q) => {
    const user = await q("SELECT balance_kobo, blocked FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if (user.rows[0]?.blocked) throw new ApiError(403, "This account is suspended. Contact support.");
    if (Number(user.rows[0]?.balance_kobo ?? 0) < toKobo(stake)) {
      throw new ApiError(402, "Your balance is too low for this stake.");
    }
    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [toKobo(stake), userId]);
    await q(
      `INSERT INTO bets (id, user_id, placed_at, stake_kobo, total_odds, bonus_pct, potential_win_kobo, status, selections)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8::jsonb)`,
      [id, userId, now, toKobo(stake), totalOdds, bonus, toKobo(potentialWin), JSON.stringify(selections)],
    );
    await addTransaction(q, userId, "stake", -toKobo(stake), `Bet ${id}`);
  });
  return id;
}

/** Current prices for the undecided selections of the user's open bets. */
async function openBetStates(userId: string) {
  await settleOpenBets(userId);
  const rows = await query("SELECT * FROM bets WHERE user_id = $1 AND status = 'open'", [userId]);
  const bets = rows.rows.map(betFromRow);
  const keys = bets.flatMap((b) => b.selections.filter((s) => (s.result ?? "pending") === "pending").map((s) => s.key));
  return { bets, states: await selectionStates([...new Set(keys)], Date.now()) };
}

/** What each open bet can be cashed out for right now. Bets that cannot be cashed out are left out. */
export async function cashoutQuotes(userId: string): Promise<Record<string, number>> {
  const { bets, states } = await openBetStates(userId);
  const quotes: Record<string, number> = {};
  for (const bet of bets) {
    const value = cashoutValue(bet, states);
    if (value !== null) quotes[bet.id] = value;
  }
  return quotes;
}

/**
 * Settle an open bet early for its current value. `expected` is the amount the
 * customer was shown: if the value has dropped below it, nothing happens and
 * the new amount is returned for them to accept.
 */
export async function cashOut(userId: string, betId: unknown, expected: unknown): Promise<number> {
  const shown = Number(expected);
  if (typeof betId !== "string" || !Number.isFinite(shown) || shown <= 0) throw new ApiError(400, "Choose a bet to cash out.");
  // prices are read before the transaction, as in settlement
  const { states } = await openBetStates(userId);

  return transaction(async (q) => {
    await q("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const row = (await q("SELECT * FROM bets WHERE id = $1 AND user_id = $2", [betId, userId])).rows[0];
    if (!row || row.status !== "open") throw new ApiError(409, "This bet is already settled.");
    const value = cashoutValue(betFromRow(row), states);
    if (value === null) throw new ApiError(409, "Cashout is not available for this bet right now.");
    if (value < shown - 0.005) throw new ApiError(409, "The cashout value changed.", { amount: value });

    await q("UPDATE bets SET status = 'cashout', payout_kobo = $1, settled_at = $2 WHERE id = $3", [toKobo(value), Date.now(), betId]);
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [toKobo(value), userId]);
    await addTransaction(q, userId, "payout", toKobo(value), `Bet ${betId} cashed out`);
    return value;
  });
}

const TOP_UPS = [1000, 5000, 10000, 50000];
const MAX_DEMO_BALANCE = 1_000_000;

/** Demo top-up. Replace with a payment provider callback before taking real deposits. */
export async function depositDemo(userId: string, amount: unknown) {
  if (paymentsMode() === "live") throw new ApiError(403, "Demo credits are not available.");
  if (!TOP_UPS.includes(Number(amount))) throw new ApiError(400, "Choose one of the top-up amounts.");
  const kobo = toKobo(Number(amount));
  await transaction(async (q) => {
    const user = await q("SELECT balance_kobo FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if (Number(user.rows[0]?.balance_kobo ?? 0) + kobo > toKobo(MAX_DEMO_BALANCE)) {
      throw new ApiError(400, `Demo balance is capped at ₦${MAX_DEMO_BALANCE.toLocaleString("en-NG")}.`);
    }
    await q("UPDATE users SET balance_kobo = balance_kobo + $1, demo_funded = TRUE WHERE id = $2", [kobo, userId]);
    await addTransaction(q, userId, "deposit", kobo, "Demo top-up");
  });
}
