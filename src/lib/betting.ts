import { LIMITS, PROMO, bonusPct } from "./format";
import type { Bet, SelectionState, SlipSelection } from "./types";

/** Bet maths shared by the bet slip (preview) and the server (the amounts that count). */

const round2 = (n: number) => Math.round(n * 100) / 100;

function payoutFor(stake: number, priced: { odds: number | null }[], multiple: boolean) {
  const totalOdds = round2(priced.reduce((acc, s) => acc * (s.odds ?? 1), 1));
  const bonus = multiple ? bonusPct(priced.filter((s) => (s.odds ?? 1) >= 1.2).length) : 0;
  const base = stake * totalOdds;
  const amount = Math.min(LIMITS.maxPayout, round2(base + (base - stake) * (bonus / 100)));
  return { totalOdds, bonus, amount };
}

/** Totals for a slip before it is placed. */
export function slipTotals(slip: SlipSelection[], stake: number) {
  const priced = slip.filter((s) => s.odds !== null);
  const { totalOdds, bonus, amount } = payoutFor(stake, priced, slip.length > 1);
  return { totalOdds, bonus, potentialWin: amount, blocked: priced.length !== slip.length };
}

/**
 * Apply current results to an open bet.
 * Returns null when nothing changed, otherwise the updated selections and, once
 * the bet is decided, its final status and payout.
 */
export function resolveBet(
  bet: Pick<Bet, "stake" | "selections" | "freebet">,
  states: Record<string, SelectionState | null>,
): { selections: SlipSelection[]; status: Bet["status"]; payout: number; insurance?: number } | null {
  const selections = bet.selections.map((s) => {
    const st = states[s.key];
    if (st === undefined || s.result !== "pending") return s;
    // a selection the odds engine no longer knows is refunded as void
    if (st === null) return { ...s, result: "void" as const };
    if (st.result === "pending") return s;
    return { ...s, result: st.result, finalScore: st.score };
  });
  if (selections.every((s, i) => s === bet.selections[i])) return null;

  const lost = selections.filter((s) => s.result === "lost").length;
  if (lost > 0) {
    // One-cut insurance: a big enough cash accumulator that has lost one selection is
    // not finished until the rest are decided, because it may get its stake back.
    const insured = !bet.freebet && selections.length >= PROMO.insuranceMinSelections && lost === 1;
    if (insured && selections.some((s) => s.result === "pending")) {
      return { selections, status: "open", payout: 0 };
    }
    const othersWon = selections.filter((s) => s.result === "won").length === selections.length - 1;
    return { selections, status: "lost", payout: 0, insurance: insured && othersWon ? Math.min(bet.stake, PROMO.insuranceMax) : 0 };
  }
  if (selections.some((s) => s.result === "pending")) return { selections, status: "open", payout: 0 };

  const won = selections.filter((s) => s.result === "won");
  if (won.length === 0) return { selections, status: "void", payout: bet.stake };
  return { selections, status: "won", payout: payoutFor(bet.stake, won, selections.length > 1).amount };
}

/** House margin removed from each price when valuing a bet, and the fee kept on a cashout. */
const CASHOUT_MARGIN = 1.065;
const CASHOUT_FEE = 0.05;

/**
 * What an open bet can be cashed out for now, or null if it cannot be.
 * It is the payout the bet would win, times the chance it still wins at current
 * prices, less a fee. Every undecided selection must have a live price.
 */
export function cashoutValue(
  bet: Pick<Bet, "stake" | "selections">,
  states: Record<string, SelectionState | null>,
): number | null {
  let chance = 1;
  const alive: { odds: number | null }[] = [];
  for (const s of bet.selections) {
    const result = s.result ?? "pending";
    if (result === "lost") return null;
    if (result === "void") continue;
    alive.push(s);
    if (result === "won") continue;
    const st = states[s.key];
    if (!st || st.result !== "pending" || st.eventStatus === "finished" || st.odds === null) return null;
    chance *= Math.min(1, 1 / st.odds / CASHOUT_MARGIN);
  }
  if (alive.length === 0) return null;
  const win = payoutFor(bet.stake, alive, bet.selections.length > 1).amount;
  const value = Math.floor(win * chance * (1 - CASHOUT_FEE) * 100) / 100;
  return value >= 1 ? Math.min(value, win) : null;
}
