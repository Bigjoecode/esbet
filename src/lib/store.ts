"use client";

import { useSyncExternalStore } from "react";
import { LIMITS } from "./format";
import type { Account, Bet, SelectionState, SlipSelection, Transaction, User } from "./types";

export { slipTotals } from "./betting";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

interface State {
  /** "loading" until the first /api/me response */
  session: "loading" | "guest" | "user";
  user: User | null;
  paymentsMode: Account["paymentsMode"];
  isAdmin: boolean;
  emailOn: boolean;
  freebet: number;
  refCode: string;
  referrals: Account["referrals"];
  balance: number;
  bets: Bet[];
  txns: Transaction[];
  slip: SlipSelection[];
  stake: number;
  toasts: Toast[];
  slipOpen: boolean;
  authOpen: "login" | "register" | "reset" | null;
}

/** Only the bet slip lives in the browser. Balances and bets belong to the server. */
const STORAGE_KEY = "esbet:slip:v2";

const initial: State = {
  session: "loading",
  user: null,
  paymentsMode: "off",
  isAdmin: false,
  emailOn: false,
  freebet: 0,
  refCode: "",
  referrals: { joined: 0, rewarded: 0 },
  balance: 0,
  bets: [],
  txns: [],
  slip: [],
  stake: 500,
  toasts: [],
  slipOpen: false,
  authOpen: null,
};

let state = initial;
let hydrated = false;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (hydrated && ("slip" in patch || "stake" in patch)) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ slip: state.slip, stake: state.stake }));
    } catch {
      // storage full or blocked: the slip still works in memory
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

let seq = 0;

export async function post(url: string, body: unknown = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export const actions = {
  /** Restore the saved slip, then load the session. */
  hydrate() {
    if (hydrated) return;
    hydrated = true;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
      if (Array.isArray(saved.slip)) set({ slip: saved.slip, stake: Number(saved.stake) || initial.stake });
      localStorage.removeItem("esbet:v1"); // pre-accounts demo data
    } catch {
      // corrupt storage: start with an empty slip
    }
    void actions.refresh();
  },

  /** Apply server account state. Announces bets that settled since the last update. */
  applyAccount(account: Account | null) {
    if (!account) {
      set({ session: "guest", user: null, paymentsMode: "off", isAdmin: false, freebet: 0, refCode: "", balance: 0, bets: [], txns: [] });
      return;
    }
    const wasOpen = new Set(state.bets.filter((b) => b.status === "open").map((b) => b.id));
    const sameUser = state.user?.id === account.user.id;
    set({
      session: "user",
      user: account.user,
      paymentsMode: account.paymentsMode,
      isAdmin: account.isAdmin,
      emailOn: account.emailOn,
      freebet: account.freebet,
      refCode: account.refCode,
      referrals: account.referrals,
      balance: account.balance,
      bets: account.bets,
      txns: account.txns,
    });
    if (!sameUser) return;
    for (const bet of account.bets) {
      if (!wasOpen.has(bet.id) || bet.status === "open") continue;
      if (bet.status === "won") actions.toast(`Bet ${bet.id} won. Payout credited.`, "success");
      else if (bet.status === "void") actions.toast(`Bet ${bet.id} was void. Stake refunded.`, "info");
      else if (bet.status === "cashout") continue; // the cashout itself already confirmed it
      else actions.toast(`Bet ${bet.id} lost.`, "info");
    }
  },

  /** Reload the account. The server settles finished bets as part of this call. */
  async refresh() {
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (res.ok) actions.applyAccount((await res.json()).account);
      else if (state.session === "loading") set({ session: "guest" });
    } catch {
      if (state.session === "loading") set({ session: "guest" });
    }
  },

  /** Log in or register. Returns an error message, or null on success. */
  async authenticate(
    mode: "login" | "register",
    form: { name?: string; phone: string; email?: string; password: string; adult?: boolean; ref?: string },
  ): Promise<{ error: string; field?: string } | null> {
    try {
      const { ok, data } = await post(`/api/auth/${mode}`, form);
      if (!ok) return { error: data.error ?? "Could not sign you in. Try again.", field: data.field };
      actions.applyAccount(data.account);
      set({ authOpen: null });
      const account = data.account as Account;
      const codeSent = mode === "register" && account.emailOn && !account.user.emailVerified;
      actions.toast(
        mode !== "register"
          ? "Welcome back!"
          : codeSent
            ? "Account created. We emailed you a code: enter it in Wallet to verify your email."
            : "Account created. Welcome to ESBet!",
        "success",
      );
      return null;
    } catch {
      return { error: "Connection problem. Check your network and try again." };
    }
  },

  async logout() {
    // stop this device getting the account's bet notifications after logging out
    try {
      const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
    } catch {
      // logging out matters more than tidying up the subscription
    }
    await post("/api/auth/logout").catch(() => null);
    actions.applyAccount(null);
    actions.toast("You are logged out.", "info");
  },

  async deposit(amount: number) {
    try {
      const { ok, data } = await post("/api/wallet/deposit", { amount });
      if (!ok) return actions.toast(data.error ?? "Top-up failed. Try again.", "error");
      actions.applyAccount(data.account);
      actions.toast("Demo credits added to your wallet.", "success");
    } catch {
      actions.toast("Connection problem. Top-up was not added.", "error");
    }
  },

  openAuth(mode: "login" | "register" | "reset" | null) {
    set({ authOpen: mode, slipOpen: mode ? false : state.slipOpen });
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
};
