import "server-only";

import { randomUUID } from "node:crypto";
import { cashoutValue, resolveBet, slipTotals } from "../betting";
import { LIMITS, PROMO } from "../format";
import { selectionStates } from "../odds";
import type { Account, Bet, SlipSelection, Transaction } from "../types";
import { ApiError, isAdminPhone, newRefCode } from "./auth";
import { query, transaction, type Query, type Row } from "./db";
import { emailMode } from "./email";
import { customerLabel, link, money, notifyCustomer, notifyStaff } from "./notify";
import { demoCredits, paymentsMode } from "./mode";
import { reconcilePayments } from "./payments";

/**
 * Money is stored in cents and exposed to the client in dollars. The columns and helpers
 * are still named "kobo" and "naira" from when the site ran in naira.
 */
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
    freebet: Boolean(row.freebet),
  };
}

export async function addTransaction(
  q: Query,
  userId: string,
  type: Transaction["type"],
  kobo: number,
  note: string,
  wallet: "cash" | "freebet" = "cash",
) {
  await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note, wallet) VALUES ($1, $2, $3, $4, $5, $6)", [
    userId,
    Date.now(),
    type,
    kobo,
    note,
    wallet,
  ]);
}

/**
 * Promotions triggered by a deposit. Call inside the transaction that credits it.
 * First deposit: the welcome bonus. First deposit of a referred customer that is
 * large enough: a free bet for them and for whoever referred them.
 */
export async function onDeposit(q: Query, userId: string, kobo: number) {
  const user = (await q("SELECT name, first_deposit_at, referred_by, ref_rewarded FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
  if (!user) return;

  if (user.first_deposit_at === null) {
    const welcome = Math.min(Math.floor((kobo * PROMO.welcomePct) / 100), PROMO.welcomeMax * 100);
    await q("UPDATE users SET first_deposit_at = $1, freebet_kobo = freebet_kobo + $2 WHERE id = $3", [Date.now(), welcome, userId]);
    if (welcome > 0) await addTransaction(q, userId, "bonus", welcome, "Welcome bonus on your first deposit", "freebet");
  }

  if (user.referred_by && !user.ref_rewarded && kobo >= PROMO.referralMinDeposit * 100) {
    await q("UPDATE users SET ref_rewarded = TRUE, freebet_kobo = freebet_kobo + $1 WHERE id = $2", [PROMO.refereeReward * 100, userId]);
    await addTransaction(q, userId, "bonus", PROMO.refereeReward * 100, "Referral bonus for joining with a code", "freebet");
    // this customer is already counted, so the cap is checked with <=
    const count = await q("SELECT COUNT(*) AS n FROM users WHERE referred_by = $1 AND ref_rewarded", [user.referred_by]);
    if (Number(count.rows[0].n) <= PROMO.referralCap) {
      const paid = await q("UPDATE users SET freebet_kobo = freebet_kobo + $1 WHERE id = $2 AND NOT blocked RETURNING id", [
        PROMO.referrerReward * 100,
        user.referred_by,
      ]);
      if (paid.rows[0]) {
        const first = String(user.name).split(" ")[0];
        await addTransaction(q, user.referred_by, "bonus", PROMO.referrerReward * 100, `Referral reward: ${first} made a first deposit`, "freebet");
      }
    }
  }
}

/** Settle any of the user's open bets whose matches have finished, crediting winnings. */
/** A bet that has just been decided, for telling its owner. `paid` is the cash credited, in naira. */
export interface SettledBet {
  id: string;
  status: Bet["status"];
  paid: number;
  freebet: boolean;
  /** Stake returned as a free bet by one-cut insurance, in dollars. */
  insurance: number;
}

export async function settleOpenBets(userId: string): Promise<SettledBet[]> {
  const settled: SettledBet[] = [];
  const open = await query("SELECT * FROM bets WHERE user_id = $1 AND status = 'open'", [userId]);
  if (open.rows.length === 0) return settled;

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
      if (bet.freebet) {
        // a free bet pays its winnings in cash; a void one goes back to the free bet balance
        const winnings = outcome.status === "won" ? Math.max(0, toKobo(outcome.payout) - toKobo(bet.stake)) : 0;
        await q("UPDATE bets SET selections = $1::jsonb, status = $2, payout_kobo = $3, settled_at = $4 WHERE id = $5", [
          JSON.stringify(outcome.selections),
          outcome.status,
          winnings,
          decided ? now : null,
          bet.id,
        ]);
        if (winnings > 0) {
          await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [winnings, userId]);
          await addTransaction(q, userId, "payout", winnings, `Free bet ${bet.id} won`);
        } else if (outcome.status === "void") {
          await q("UPDATE users SET freebet_kobo = freebet_kobo + $1 WHERE id = $2", [toKobo(bet.stake), userId]);
          await addTransaction(q, userId, "refund", toKobo(bet.stake), `Free bet ${bet.id} void`, "freebet");
        }
        if (decided) settled.push({ id: bet.id, status: outcome.status, paid: winnings / 100, freebet: true, insurance: 0 });
        continue;
      }
      const insurance = outcome.insurance ?? 0;
      if (insurance > 0) {
        await q("UPDATE users SET freebet_kobo = freebet_kobo + $1 WHERE id = $2", [toKobo(insurance), userId]);
        await addTransaction(q, userId, "bonus", toKobo(insurance), `One-cut insurance: bet ${bet.id} lost by one selection`, "freebet");
      }
      if (decided) settled.push({ id: bet.id, status: outcome.status, paid: outcome.payout, freebet: false, insurance });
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
  for (const bet of settled) {
    if (bet.status !== "won" || bet.paid <= 0) continue;
    await notifyCustomer(userId, "wins", () => ({
      subject: `You won ${money(bet.paid)}!`,
      lines: [`Congratulations: your ${bet.freebet ? "free bet" : "bet"} ${bet.id} won, and ${money(bet.paid)} has been added to your balance.`],
      action: link("See your bets", "/bets"),
    }));
    await notifyStaff("bigWin", async (settings) =>
      bet.paid < settings.bigWin
        ? null
        : {
            subject: `Large win paid: ${money(bet.paid)}`,
            lines: [`${await customerLabel(userId)} won ${money(bet.paid)} on bet ${bet.id}. It has been added to their balance.`],
            action: link("Open the dashboard", "/admin#overview"),
          },
    );
  }
  return settled;
}

/** Everything the client shows for a signed-in user. Settles finished bets first. */
export async function getAccount(userId: string): Promise<Account | null> {
  await settleOpenBets(userId);
  await reconcilePayments(userId);
  const [user, bets, txns] = await Promise.all([
    query("SELECT id, name, phone, email, email_verified, balance_kobo, freebet_kobo, ref_code FROM users WHERE id = $1", [userId]),
    query("SELECT * FROM bets WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 100", [userId]),
    query("SELECT * FROM transactions WHERE user_id = $1 ORDER BY id DESC LIMIT 100", [userId]),
  ]);
  const u = user.rows[0];
  if (!u) return null;
  if (!u.ref_code) {
    // accounts created before referrals existed get their code on first use
    u.ref_code = newRefCode();
    await query("UPDATE users SET ref_code = $1 WHERE id = $2 AND ref_code IS NULL", [u.ref_code, userId]);
  }
  const referred = await query("SELECT COUNT(*) AS joined, COUNT(*) FILTER (WHERE ref_rewarded) AS rewarded FROM users WHERE referred_by = $1", [userId]);
  return {
    user: { id: u.id, name: u.name, phone: u.phone, email: u.email ?? null, emailVerified: Boolean(u.email_verified) },
    emailOn: emailMode() !== "off",
    paymentsMode: paymentsMode(),
    isAdmin: isAdminPhone(u.phone),
    balance: toNaira(u.balance_kobo),
    freebet: toNaira(u.freebet_kobo),
    refCode: u.ref_code,
    referrals: {
      joined: Number(referred.rows[0].joined),
      rewarded: Math.min(Number(referred.rows[0].rewarded), PROMO.referralCap),
    },
    bets: bets.rows.map(betFromRow),
    txns: txns.rows.map((t) => ({
      id: String(t.id),
      at: Number(t.at),
      type: t.type,
      amount: toNaira(t.amount_kobo),
      note: t.note,
      wallet: t.wallet === "freebet" ? ("freebet" as const) : ("cash" as const),
    })),
  };
}

/** Validate a bet against current prices, take the stake and store the bet, all in one transaction. */
export async function placeBet(userId: string, input: { stake: unknown; selections: unknown; freebet?: unknown }) {
  const freebet = input.freebet === true;
  const stake = Number(input.stake);
  const picks = Array.isArray(input.selections) ? (input.selections as { key?: unknown; odds?: unknown }[]) : [];

  if (!Number.isInteger(stake) || stake < LIMITS.minStake || stake > LIMITS.maxStake) {
    throw new ApiError(400, `Stake must be a whole amount between $${LIMITS.minStake} and $${LIMITS.maxStake}.`);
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
    const shut = state.eventStatus === "finished" || (state.eventStatus === "live" && /^[xvc]-/.test(eventId));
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

  const { totalOdds, bonus, potentialWin: fullPayout } = slipTotals(selections, stake);
  if (freebet && totalOdds < PROMO.freebetMinOdds) {
    throw new ApiError(400, `A free bet needs total odds of ${PROMO.freebetMinOdds.toFixed(2)} or more.`);
  }
  // a free bet does not return its stake
  const potentialWin = freebet ? Math.max(0, fullPayout - stake) : fullPayout;
  const id = "ES" + randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();

  await transaction(async (q) => {
    const user = await q("SELECT balance_kobo, freebet_kobo, blocked FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if (user.rows[0]?.blocked) throw new ApiError(403, "This account is suspended. Contact support.");
    if (Number(user.rows[0]?.[freebet ? "freebet_kobo" : "balance_kobo"] ?? 0) < toKobo(stake)) {
      throw new ApiError(402, freebet ? "Your free bet balance is too low for this stake." : "Your balance is too low for this stake.");
    }
    await q(`UPDATE users SET ${freebet ? "freebet_kobo = freebet_kobo" : "balance_kobo = balance_kobo"} - $1 WHERE id = $2`, [toKobo(stake), userId]);
    await q(
      `INSERT INTO bets (id, user_id, placed_at, stake_kobo, total_odds, bonus_pct, potential_win_kobo, status, selections, freebet)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8::jsonb, $9)`,
      [id, userId, now, toKobo(stake), totalOdds, bonus, toKobo(potentialWin), JSON.stringify(selections), freebet],
    );
    await addTransaction(q, userId, "stake", -toKobo(stake), freebet ? `Free bet ${id}` : `Bet ${id}`, freebet ? "freebet" : "cash");
  });
  await notifyStaff("bigBet", async (settings) =>
    stake < settings.bigBet
      ? null
      : {
          subject: `Large bet: ${money(stake)} to win ${money(potentialWin)}`,
          lines: [
            `${await customerLabel(userId)} placed bet ${id}: ${money(stake)}${freebet ? " (free bet)" : ""} at odds ${totalOdds.toFixed(2)}, to win ${money(potentialWin)}.`,
            ...selections.map((s) => `${s.home} v ${s.away}: ${s.marketName}, ${s.selectionLabel} @ ${(s.odds ?? 0).toFixed(2)}`),
          ],
          action: link("Open bets", "/admin#bets"),
        },
  );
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
    // free bets cannot be cashed out
    const value = bet.freebet ? null : cashoutValue(bet, states);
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
    const value = row.freebet ? null : cashoutValue(betFromRow(row), states);
    if (value === null) throw new ApiError(409, "Cashout is not available for this bet right now.");
    if (value < shown - 0.005) throw new ApiError(409, "The cashout value changed.", { amount: value });

    await q("UPDATE bets SET status = 'cashout', payout_kobo = $1, settled_at = $2 WHERE id = $3", [toKobo(value), Date.now(), betId]);
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [toKobo(value), userId]);
    await addTransaction(q, userId, "payout", toKobo(value), `Bet ${betId} cashed out`);
    return value;
  });
}

const TOP_UPS = [10, 50, 100, 500];
const MAX_DEMO_BALANCE = 10_000;

/** Demo top-up. Replace with a payment provider callback before taking real deposits. */
export async function depositDemo(userId: string, amount: unknown) {
  if (!demoCredits()) throw new ApiError(403, "Demo credits are not available.");
  if (!TOP_UPS.includes(Number(amount))) throw new ApiError(400, "Choose one of the top-up amounts.");
  const kobo = toKobo(Number(amount));
  await transaction(async (q) => {
    const user = await q("SELECT balance_kobo FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if (Number(user.rows[0]?.balance_kobo ?? 0) + kobo > toKobo(MAX_DEMO_BALANCE)) {
      throw new ApiError(400, `Demo balance is capped at $${MAX_DEMO_BALANCE.toLocaleString("en-US")}.`);
    }
    await q("UPDATE users SET balance_kobo = balance_kobo + $1, demo_funded = TRUE WHERE id = $2", [kobo, userId]);
    await addTransaction(q, userId, "deposit", kobo, "Demo top-up");
    await onDeposit(q, userId, kobo);
  });
}
