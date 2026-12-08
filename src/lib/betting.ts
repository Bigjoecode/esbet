import { LIMITS, bonusPct } from "./format";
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
  bet: Pick<Bet, "stake" | "selections">,
  states: Record<string, SelectionState | null>,
): { selections: SlipSelection[]; status: Bet["status"]; payout: number } | null {
  const selections = bet.selections.map((s) => {
    const st = states[s.key];
    if (st === undefined || s.result !== "pending") return s;
    // a selection the odds engine no longer knows is refunded as void
    if (st === null) return { ...s, result: "void" as const };
    if (st.result === "pending") return s;
    return { ...s, result: st.result, finalScore: st.score };
  });
  if (selections.every((s, i) => s === bet.selections[i])) return null;

  if (selections.some((s) => s.result === "lost")) return { selections, status: "lost", payout: 0 };
  if (selections.some((s) => s.result === "pending")) return { selections, status: "open", payout: 0 };

  const won = selections.filter((s) => s.result === "won");
  if (won.length === 0) return { selections, status: "void", payout: bet.stake };
  return { selections, status: "won", payout: payoutFor(bet.stake, won, selections.length > 1).amount };
}
