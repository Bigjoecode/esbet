"use client";

import { useSyncExternalStore } from "react";
import { LIMITS, bonusPct } from "./format";
import type { Bet, SelectionState, SlipSelection, Transaction } from "./types";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

interface State {
  hydrated: boolean;
  balance: number;
  slip: SlipSelection[];
  stake: number;
  bets: Bet[];
  txns: Transaction[];
  toasts: Toast[];
  slipOpen: boolean;
}

const STORAGE_KEY = "esbet:v1";
const PERSISTED = ["balance", "slip", "stake", "bets", "txns"] as const;

const initial: State = {
  hydrated: false,
  balance: LIMITS.startingBalance,
  slip: [],
  stake: 500,
  bets: [],
  txns: [],
  toasts: [],
  slipOpen: false,
};

let state = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (state.hydrated && PERSISTED.some((k) => k in patch)) {
    try {
      const saved = Object.fromEntries(PERSISTED.map((k) => [k, state[k]]));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // storage full or blocked: the session still works in memory
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Select a slice of the store. Selectors must return a stored reference, not a new object. */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(initial),
  );
}

export const getState = () => state;

const round2 = (n: number) => Math.round(n * 100) / 100;
let seq = 0;
const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

function txn(type: Transaction["type"], amount: number, note: string): Transaction {
  return { id: uid(), at: Date.now(), type, amount, note };
}

/** Totals for the current slip. */
export function slipTotals(slip: SlipSelection[], stake: number) {
  const priced = slip.filter((s) => s.odds !== null);
  const totalOdds = round2(priced.reduce((acc, s) => acc * (s.odds as number), 1));
  const bonus = slip.length > 1 ? bonusPct(priced.filter((s) => (s.odds as number) >= 1.2).length) : 0;
  const base = stake * totalOdds;
  const potentialWin = Math.min(LIMITS.maxPayout, round2(base + (base - stake) * (bonus / 100)));
  return { totalOdds, bonus, potentialWin, blocked: priced.length !== slip.length };
}

export const actions = {
  hydrate() {
    if (state.hydrated) return;
    let saved: Partial<State> = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    } catch {
      // corrupt storage: start fresh
    }
    const firstVisit = !Array.isArray(saved.txns);
    set({
      ...Object.fromEntries(PERSISTED.filter((k) => k in saved).map((k) => [k, saved[k]])),
      hydrated: true,
    });
    if (firstVisit) {
      set({ txns: [txn("deposit", LIMITS.startingBalance, "Welcome demo credits")] });
    }
  },

  toast(text: string, kind: Toast["kind"] = "info") {
    const id = ++seq;
    set({ toasts: [...state.toasts.slice(-2), { id, kind, text }] });
    setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), 4000);
  },

  setSlipOpen(slipOpen: boolean) {
    set({ slipOpen });
  },

  /** Add a selection, or remove it if already in the slip. One selection per match. */
  toggle(sel: SlipSelection) {
    if (state.slip.some((s) => s.key === sel.key)) {
      set({ slip: state.slip.filter((s) => s.key !== sel.key) });
      return;
    }
    const others = state.slip.filter((s) => s.eventId !== sel.eventId);
    if (others.length >= LIMITS.maxSelections) {
      actions.toast(`A bet slip holds at most ${LIMITS.maxSelections} selections`, "error");
      return;
    }
    set({ slip: [...others, sel] });
  },

  remove(key: string) {
    set({ slip: state.slip.filter((s) => s.key !== key) });
  },

  clearSlip() {
    set({ slip: [] });
  },

  loadSlip(slip: SlipSelection[]) {
    set({ slip, slipOpen: true });
  },

  setStake(stake: number) {
    set({ stake: Math.max(0, Math.min(LIMITS.maxStake, Math.floor(stake) || 0)) });
  },

  /** Refresh slip prices from the server. Returns true if any price moved. */
  syncSlip(states: Record<string, SelectionState | null>): boolean {
    let changed = false;
    const slip = state.slip.map((s) => {
      const st = states[s.key];
      if (st === undefined) return s;
      const odds = st && st.eventStatus !== "finished" ? st.odds : null;
      const live = st?.eventStatus === "live";
      if (odds === s.odds && live === Boolean(s.live)) return s;
      changed = changed || odds !== s.odds;
      return { ...s, odds, live };
    });
    if (slip.some((s, i) => s !== state.slip[i])) set({ slip });
    return changed;
  },

  deposit(amount: number) {
    set({
      balance: round2(state.balance + amount),
      txns: [txn("deposit", amount, "Demo top-up"), ...state.txns].slice(0, 200),
    });
    actions.toast("Demo credits added to your wallet", "success");
  },

  /** Record a ticket the server accepted and take the stake. */
  recordBet(ticket: { id: string; placedAt: number; stake: number }) {
    const { totalOdds, bonus, potentialWin } = slipTotals(state.slip, ticket.stake);
    const bet: Bet = {
      id: ticket.id,
      placedAt: ticket.placedAt,
      stake: ticket.stake,
      totalOdds,
      bonusPct: bonus,
      potentialWin,
      selections: state.slip.map((s) => ({ ...s, result: "pending" })),
      status: "open",
      payout: 0,
    };
    set({
      balance: round2(state.balance - ticket.stake),
      bets: [bet, ...state.bets].slice(0, 200),
      txns: [txn("stake", -ticket.stake, `Bet ${ticket.id}`), ...state.txns].slice(0, 200),
      slip: [],
    });
  },

  /** Apply results to open bets and pay out the ones that are fully settled. */
  settle(states: Record<string, SelectionState | null>) {
    let balance = state.balance;
    const txns: Transaction[] = [];
    const messages: [string, Toast["kind"]][] = [];

    const bets = state.bets.map((bet) => {
      if (bet.status !== "open") return bet;
      const selections = bet.selections.map((s) => {
        const st = states[s.key];
        if (st === undefined || s.result !== "pending") return s;
        // a selection the server no longer knows is refunded as void
        if (st === null) return { ...s, result: "void" as const };
        if (st.result === "pending") return s;
        return { ...s, result: st.result, finalScore: st.score };
      });
      if (selections.every((s, i) => s === bet.selections[i])) return bet;

      const lost = selections.some((s) => s.result === "lost");
      const done = selections.every((s) => s.result !== "pending");
      if (!lost && !done) return { ...bet, selections };

      if (lost) {
        messages.push([`Bet ${bet.id} lost`, "info"]);
        return { ...bet, selections, status: "lost" as const, payout: 0, settledAt: Date.now() };
      }
      const won = selections.filter((s) => s.result === "won");
      if (won.length === 0) {
        balance = round2(balance + bet.stake);
        txns.push(txn("refund", bet.stake, `Bet ${bet.id} void`));
        messages.push([`Bet ${bet.id} was void — stake refunded`, "info"]);
        return { ...bet, selections, status: "void" as const, payout: bet.stake, settledAt: Date.now() };
      }
      const odds = won.reduce((acc, s) => acc * (s.odds ?? 1), 1);
      const bonus = selections.length > 1 ? bonusPct(won.filter((s) => (s.odds ?? 1) >= 1.2).length) : 0;
      const base = bet.stake * odds;
      const payout = Math.min(LIMITS.maxPayout, round2(base + (base - bet.stake) * (bonus / 100)));
      balance = round2(balance + payout);
      txns.push(txn("payout", payout, `Bet ${bet.id} won`));
      messages.push([`Bet ${bet.id} won — payout credited`, "success"]);
      return { ...bet, selections, status: "won" as const, payout, settledAt: Date.now() };
    });

    if (bets.some((b, i) => b !== state.bets[i])) {
      set({ bets, balance, txns: [...txns, ...state.txns].slice(0, 200) });
      messages.forEach(([text, kind]) => actions.toast(text, kind));
    }
  },
};
