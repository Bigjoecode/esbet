"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { dateTime, money, oddsText } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import MatchesTab from "./AdminMatches";

/* Shapes returned by /api/admin/data (see src/lib/server/admin.ts). */
interface Figures {
  betsPlaced: number;
  stakesPlaced: number;
  betsSettled: number;
  profit: number;
  paidOut: number;
}
interface Overview {
  paymentsMode: string;
  demoCredits: boolean;
  demo: { accounts: number; held: number };
  odds: { mode: string; creditsRemaining?: number | null };
  users: { total: number; newToday: number; blocked: number; balances: number; freebets: number };
  open: { bets: number; staked: number; liability: number };
  today: Figures;
  week: Figures;
  allTime: Figures;
  deposits: { count: number; total: number };
  withdrawals: { count: number; total: number };
  pendingWithdrawals: { count: number; total: number };
  depositsToReview: { count: number; total: number };
  exposure: { eventId: string; label: string; startTime: number; bets: number; liability: number }[];
  closedEvents: { eventId: string; label: string; at: number }[];
}
interface AdminUser {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  balance: number;
  freebet: number;
  blocked: boolean;
  demoFunded: boolean;
  createdAt: number;
  bets: number;
  staked: number;
  paid: number;
}
interface AdminBet {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  placedAt: number;
  stake: number;
  totalOdds: number;
  potentialWin: number;
  status: string;
  freebet: boolean;
  payout: number;
  selections: { eventId: string; match: string; pick: string; odds: number; result: string }[];
}
interface AdminPayment {
  id: string;
  userName: string;
  userPhone: string;
  kind: string;
  amount: number;
  status: string;
  bank: string;
  method: string;
  reference: string;
  demoFunded: boolean;
  createdAt: number;
}
type DepositMethod = "bank" | "wire" | "crypto";
type MethodSettings = Record<DepositMethod, { enabled: boolean; instructions: string; image: string }> & {
  withdraw: { bank: boolean; crypto: boolean };
};
interface Txn {
  id: string;
  at: number;
  type: string;
  amount: number;
  note: string;
}
interface UserDetail {
  user: AdminUser;
  bets: AdminBet[];
  txns: Txn[];
  payments: AdminPayment[];
}
interface LogEntry {
  id: string;
  at: number;
  admin: string;
  action: string;
  target: string;
  detail: string;
}

/** Load one back-office view. `reload` fetches it again after an action. */
function useAdminData<T>(query: string) {
  const [state, setState] = useState<{ query: string; data: T | null; error: string | null }>({
    query,
    data: null,
    error: null,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/data?${query}`, { cache: "no-store" });
        const body = await res.json();
        if (cancelled) return;
        setState({ query, data: res.ok ? (body.data as T) : null, error: res.ok ? null : (body.error ?? "Could not load") });
      } catch {
        if (!cancelled) setState({ query, data: null, error: "Connection problem. Try again." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [query, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.query === query;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}

/** Run a back-office action and report the outcome as a toast. Returns the result, or null on failure. */
async function act(body: Record<string, unknown>, done: string): Promise<unknown> {
  try {
    const res = await fetch("/api/admin/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      actions.toast(data.error ?? "That did not work. Try again.", "error");
      return null;
    }
    actions.toast(done, "success");
    return data.result ?? true;
  } catch {
    actions.toast("Connection problem. Try again.", "error");
    return null;
  }
}

const STATUS_CLS: Record<string, string> = {
  open: "bg-gold/15 text-gold",
  pending: "bg-gold/15 text-gold",
  won: "bg-up/15 text-up",
  cashout: "bg-up/15 text-up",
  successful: "bg-up/15 text-up",
  lost: "bg-down/15 text-down",
  failed: "bg-down/15 text-down",
  void: "bg-surface-3 text-muted",
};

const Pill = ({ value }: { value: string }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-bold capitalize ${STATUS_CLS[value] ?? "bg-surface-3 text-muted"}`}>
    {value}
  </span>
);

const btn = "h-9 shrink-0 rounded-md border border-line px-3 text-sm font-semibold transition-colors hover:border-muted disabled:opacity-50";
const dangerBtn = "h-9 shrink-0 rounded-md border border-down/50 px-3 text-sm font-semibold text-down transition-colors hover:bg-down/10 disabled:opacity-50";
const th = "whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-3 py-2.5 align-top text-sm";

function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty: boolean }) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[640px] border-collapse">
        <thead className="bg-surface-2/60">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="px-4 py-8 text-center text-sm text-muted">Nothing here yet.</p>}
    </div>
  );
}

function Loading({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-down">
      {error}
    </p>
  ) : (
    <div className="skeleton h-40 rounded-lg" aria-hidden="true" />
  );
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p
        className={`mt-1 font-display text-2xl font-bold tabular-nums ${
          tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""
        }`}
      >
        {value}
      </p>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
    </div>
  );
}

/* ---------- Overview ---------- */

function OverviewTab() {
  const { data, error, reload } = useAdminData<Overview>("view=overview");
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;

  const profit = (f: Figures) => ({
    value: money(f.profit),
    note: `${f.betsSettled} bets settled · ${money(f.paidOut)} paid out`,
    tone: f.profit < 0 ? ("down" as const) : ("up" as const),
  });
  const closed = new Set(data.closedEvents.map((e) => e.eventId));

  async function settle() {
    setBusy(true);
    const result = (await act({ action: "settleAll" }, "Finished bets settled.")) as { stillOpen: number } | null;
    setBusy(false);
    if (result) reload();
  }
  async function clearDemo() {
    if (!data) return;
    if (
      !window.confirm(
        `Remove demo balances from ${data.demo.accounts} accounts?\n\nTheir balance and free bets go to zero, their open bets are cancelled without a refund, and any withdrawal they have waiting is cancelled. Accounts that have also made a real deposit are left alone.\n\nThis cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    const result = (await act({ action: "clearDemo" }, "Demo balances removed.")) as { accounts: number; mixed: number } | null;
    setBusy(false);
    if (result?.mixed) actions.toast(`${result.mixed} accounts with real deposits were left alone. Adjust those by hand.`, "info");
    if (result) reload();
  }
  async function toggle(eventId: string, close: boolean) {
    if (await act({ action: close ? "closeEvent" : "reopenEvent", id: eventId }, close ? "Betting closed on this match." : "Betting reopened.")) reload();
  }

  return (
    <div className="space-y-6">
      {!data.demoCredits && data.demo.accounts > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gold/40 bg-gold/10 p-4">
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">
              {data.demo.accounts} accounts still hold play money ({money(data.demo.held)}).
            </span>{" "}
            <span className="text-muted">
              They were opened while demo credits were on. Remove these balances before paying any withdrawal.
            </span>
          </p>
          <button type="button" className={dangerBtn} disabled={busy} onClick={clearDemo}>
            Remove demo balances
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Profit today" {...profit(data.today)} />
        <Stat label="Profit, 7 days" {...profit(data.week)} />
        <Stat label="Profit, all time" {...profit(data.allTime)} />
        <Stat label="Stakes today" value={money(data.today.stakesPlaced)} note={`${data.today.betsPlaced} bets placed`} />
        <Stat label="Open bets" value={String(data.open.bets)} note={`${money(data.open.staked)} staked`} />
        <Stat label="Most we could pay" value={money(data.open.liability)} note="If every open bet won" />
        <Stat label="Customers" value={String(data.users.total)} note={`${data.users.newToday} new today · ${data.users.blocked} suspended`} />
        <Stat label="Customer balances" value={money(data.users.balances)} note={`Plus ${money(data.users.freebets)} in unused free bets`} />
        <Stat label="Deposits" value={money(data.deposits.total)} note={`${data.deposits.count} payments`} />
        <Stat label="Withdrawals" value={money(data.withdrawals.total)} note={`${data.withdrawals.count} paid`} />
        <Stat
          label="Withdrawals pending"
          value={String(data.pendingWithdrawals.count)}
          note={money(data.pendingWithdrawals.total)}
        />
        <Stat
          label="Deposits to check"
          value={String(data.depositsToReview.count)}
          note={`${money(data.depositsToReview.total)} · bank, wire and crypto`}
          tone={data.depositsToReview.count > 0 ? "down" : undefined}
        />
        <Stat
          label="Odds"
          value={data.odds.mode === "simulated" ? "Simulated" : "Real feed"}
          note={
            data.odds.mode === "simulated"
              ? `Payments: ${data.paymentsMode}`
              : `${data.odds.creditsRemaining ?? "?"} credits left · payments: ${data.paymentsMode}`
          }
        />
      </div>

      <section aria-labelledby="exposure">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <h2 id="exposure" className="font-display text-xl font-bold uppercase tracking-wide">
            Risk by match
          </h2>
          <button type="button" className={btn} disabled={busy} onClick={settle}>
            {busy ? "Settling…" : "Settle finished bets"}
          </button>
        </div>
        <Table head={["Match", "Kick-off", "Open bets", "Most we could pay", ""]} empty={data.exposure.length === 0}>
          {data.exposure.map((e) => (
            <tr key={e.eventId}>
              <td className={td}>
                <Link href={`/event/${e.eventId}`} className="font-medium hover:text-volt">
                  {e.label}
                </Link>
              </td>
              <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(e.startTime)}</td>
              <td className={`${td} tabular-nums`}>{e.bets}</td>
              <td className={`${td} font-semibold tabular-nums`}>{money(e.liability)}</td>
              <td className={`${td} text-right`}>
                {closed.has(e.eventId) ? (
                  <button type="button" className={btn} onClick={() => toggle(e.eventId, false)}>
                    Reopen betting
                  </button>
                ) : (
                  <button type="button" className={dangerBtn} onClick={() => toggle(e.eventId, true)}>
                    Close betting
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </section>

      {data.closedEvents.length > 0 && (
        <section aria-labelledby="closed">
          <h2 id="closed" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
            Matches closed for betting
          </h2>
          <Table head={["Match", "Closed", ""]} empty={false}>
            {data.closedEvents.map((e) => (
              <tr key={e.eventId}>
                <td className={td}>
                  <Link href={`/event/${e.eventId}`} className="font-medium hover:text-volt">
                    {e.label}
                  </Link>
                </td>
                <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(e.at)}</td>
                <td className={`${td} text-right`}>
                  <button type="button" className={btn} onClick={() => toggle(e.eventId, false)}>
                    Reopen betting
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </section>
      )}
    </div>
  );
}

/* ---------- Bets ---------- */

function BetRows({ bets, showUser, onChange }: { bets: AdminBet[]; showUser: boolean; onChange: () => void }) {
  async function voidBet(bet: AdminBet) {
    if (!window.confirm(`Void bet ${bet.id} and return ${money(bet.stake)} to the customer? This cannot be undone.`)) return;
    if (await act({ action: "voidBet", id: bet.id }, "Bet voided and stake returned.")) onChange();
  }
  return (
    <Table
      head={["Bet", ...(showUser ? ["Customer"] : []), "Selections", "Stake", "To win", "Status", ""]}
      empty={bets.length === 0}
    >
      {bets.map((b) => (
        <tr key={b.id}>
          <td className={`${td} whitespace-nowrap`}>
            <span className="font-medium">{b.id}</span>
            <span className="block text-xs text-muted">{dateTime(b.placedAt)}</span>
          </td>
          {showUser && (
            <td className={`${td} whitespace-nowrap`}>
              {b.userName}
              <span className="block text-xs text-muted">{b.userPhone}</span>
            </td>
          )}
          <td className={td}>
            <ul className="space-y-1">
              {b.selections.map((s, i) => (
                <li key={i} className="text-xs">
                  <Link href={`/event/${s.eventId}`} className="font-medium text-ink hover:text-volt">
                    {s.match}
                  </Link>
                  <span className="text-muted">
                    {" "}
                    · {s.pick} @ {oddsText(s.odds)} · {s.result}
                  </span>
                </li>
              ))}
            </ul>
          </td>
          <td className={`${td} whitespace-nowrap tabular-nums`}>{money(b.stake)}</td>
          <td className={`${td} whitespace-nowrap tabular-nums`}>
            {money(b.status === "open" ? b.potentialWin : b.payout)}
            <span className="block text-xs text-muted">{b.status === "open" ? `odds ${oddsText(b.totalOdds)}` : "paid"}</span>
          </td>
          <td className={td}>
            <Pill value={b.status} />
            {b.freebet && <span className="mt-1 block text-xs font-semibold text-gold">Free bet</span>}
          </td>
          <td className={`${td} text-right`}>
            {b.status === "open" && (
              <button type="button" className={dangerBtn} onClick={() => voidBet(b)}>
                Void
              </button>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Chips({ label, options, value, onPick }: { label: string; options: [string, string][]; value: string; onPick: (v: string) => void }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar mb-3 flex gap-1.5 relative overflow-x-auto">
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors ${
            value === id ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function BetsTab() {
  const [status, setStatus] = useState("open");
  const { data, error, reload } = useAdminData<AdminBet[]>(`view=bets&status=${status}`);
  return (
    <>
      <Chips
        label="Bet status"
        value={status}
        onPick={setStatus}
        options={[["open", "Open"], ["won", "Won"], ["lost", "Lost"], ["cashout", "Cashed out"], ["void", "Void"], ["", "All"]]}
      />
      {data ? <BetRows bets={data} showUser onChange={reload} /> : <Loading error={error} />}
      <p className="mt-2 text-xs text-muted">Showing the latest 100.</p>
    </>
  );
}

/* ---------- Users ---------- */

function UserPanel({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, reload } = useAdminData<UserDetail>(`view=user&id=${encodeURIComponent(id)}`);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [newEmail, setNewEmail] = useState("");

  if (!data) {
    return (
      <>
        <button type="button" className={`${btn} mb-3`} onClick={onBack}>
          Back to customers
        </button>
        <Loading error={error} />
      </>
    );
  }
  const u = data.user;

  async function block() {
    const verb = u.blocked ? "Restore" : "Suspend";
    if (!window.confirm(`${verb} ${u.name} (${u.phone})?${u.blocked ? "" : " They will be signed out and unable to log in or bet."}`)) return;
    if (await act({ action: u.blocked ? "unblock" : "block", id: u.id }, u.blocked ? "Account restored." : "Account suspended.")) reload();
  }
  async function saveEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Set ${u.name}'s email to ${newEmail} and mark it verified? Whoever controls that address can reset this account's password. Only do this after confirming the customer's identity.`)) return;
    if (await act({ action: "setEmail", id: u.id, email: newEmail }, "Email set and marked verified.")) {
      setNewEmail("");
      reload();
    }
  }
  async function adjust(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act({ action: "adjust", id: u.id, amount: Number(amount), note }, "Balance adjusted.");
    setBusy(false);
    if (!ok) return;
    setAmount("");
    setNote("");
    reload();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={btn} onClick={onBack}>
          Back to customers
        </button>
        <button type="button" className={u.blocked ? btn : dangerBtn} onClick={block}>
          {u.blocked ? "Restore account" : "Suspend account"}
        </button>
      </div>

      <div>
        <h2 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold uppercase tracking-wide">
          {u.name} {u.blocked && <Pill value="suspended" />}
        </h2>
        <p className="text-sm text-muted">
          {u.phone} · {u.email ? `${u.email} (${u.emailVerified ? "verified" : "not verified"})` : "no email"} · joined{" "}
          {dateTime(u.createdAt)}
          {u.demoFunded ? " · has held demo credits" : ""}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Balance" value={money(u.balance)} note={`Free bets: ${money(u.freebet)}`} />
        <Stat label="Bets" value={String(u.bets)} />
        <Stat label="Staked" value={money(u.staked)} />
        <Stat
          label="Customer result"
          value={money(u.paid - u.staked)}
          note="Paid out minus staked, open bets included"
          tone={u.paid - u.staked > 0 ? "down" : "up"}
        />
      </div>

      <form onSubmit={adjust} className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-1 text-sm font-semibold">Adjust balance</h3>
        <p className="mb-3 text-xs text-muted">
          Use a negative amount to debit. The customer sees the reason in their transactions.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-muted">
            Amount ($)
            <input
              type="number"
              inputMode="numeric"
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="-500 or 2000"
              className="mt-1 block h-10 w-36 rounded-md border border-line bg-bg px-3 text-sm text-ink"
            />
          </label>
          <label className="min-w-48 flex-1 text-xs font-medium text-muted">
            Reason
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Goodwill credit for delayed payout"
              className="mt-1 block h-10 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink"
            />
          </label>
          <button type="submit" disabled={busy} className="h-10 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50">
            {busy ? "Saving…" : "Apply"}
          </button>
        </div>
      </form>

      <form onSubmit={saveEmail} className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-1 text-sm font-semibold">Set email address</h3>
        <p className="mb-3 text-xs text-muted">
          For a customer who is locked out. The address is marked verified, so they can then use Forgot password.
          Confirm their identity first.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 text-xs font-medium text-muted">
            Email address
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="mt-1 block h-10 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink"
            />
          </label>
          <button type="submit" className={`${btn} h-10`}>
            Set email
          </button>
        </div>
      </form>

      <section aria-labelledby="user-bets">
        <h3 id="user-bets" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
          Bets
        </h3>
        <BetRows bets={data.bets} showUser={false} onChange={reload} />
      </section>

      <section aria-labelledby="user-txns">
        <h3 id="user-txns" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
          Transactions
        </h3>
        <Table head={["When", "Type", "Amount", "Note"]} empty={data.txns.length === 0}>
          {data.txns.map((t) => (
            <tr key={t.id}>
              <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(t.at)}</td>
              <td className={`${td} capitalize`}>{t.type}</td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums ${t.amount < 0 ? "text-down" : "text-up"}`}>
                {t.amount < 0 ? "−" : "+"}
                {money(Math.abs(t.amount))}
              </td>
              <td className={`${td} text-muted`}>{t.note}</td>
            </tr>
          ))}
        </Table>
      </section>

      {data.payments.length > 0 && (
        <section aria-labelledby="user-payments">
          <h3 id="user-payments" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
            Payments
          </h3>
          <PaymentRows payments={data.payments} showUser={false} />
        </section>
      )}
    </div>
  );
}

function UsersTab() {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error } = useAdminData<AdminUser[]>(`view=users&q=${encodeURIComponent(search)}`);

  if (selected) return <UserPanel id={selected} onBack={() => setSelected(null)} />;
  return (
    <>
      <form
        role="search"
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(typed);
        }}
      >
        <label className="sr-only" htmlFor="user-search">
          Search customers by name or phone
        </label>
        <input
          id="user-search"
          type="search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Name or phone number"
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm sm:max-w-xs"
        />
        <button type="submit" className={`${btn} h-10`}>
          Search
        </button>
      </form>
      {data ? (
        <Table head={["Customer", "Balance", "Bets", "Staked", "Paid out", "Joined", ""]} empty={data.length === 0}>
          {data.map((u) => (
            <tr key={u.id}>
              <td className={`${td} whitespace-nowrap`}>
                <span className="font-medium">{u.name}</span> {u.blocked && <Pill value="suspended" />}
                <span className="block text-xs text-muted">{u.phone}</span>
              </td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{money(u.balance)}</td>
              <td className={`${td} tabular-nums`}>{u.bets}</td>
              <td className={`${td} whitespace-nowrap tabular-nums`}>{money(u.staked)}</td>
              <td className={`${td} whitespace-nowrap tabular-nums`}>{money(u.paid)}</td>
              <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(u.createdAt)}</td>
              <td className={`${td} text-right`}>
                <button type="button" className={btn} onClick={() => setSelected(u.id)} aria-label={`Open ${u.name}`}>
                  Open
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Loading error={error} />
      )}
      <p className="mt-2 text-xs text-muted">Showing the newest 50 matches. Search to find anyone else.</p>
    </>
  );
}

/* ---------- Payments and log ---------- */

function PaymentRows({ payments, showUser, onChange }: { payments: AdminPayment[]; showUser: boolean; onChange?: () => void }) {
  async function approve(p: AdminPayment) {
    const typed = window.prompt(
      `Approve this ${p.method.toLowerCase()} deposit for ${p.userName || "this customer"}?\n\nOnly approve after the money has arrived. Enter the amount received in dollars:`,
      String(p.amount),
    );
    if (typed === null) return;
    const amount = Number(typed.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) return actions.toast("Enter the amount received as a number.", "error");
    if (await act({ action: "approveDeposit", id: p.id, amount }, `Deposit approved. ${money(amount)} credited.`)) onChange?.();
  }
  async function reject(p: AdminPayment) {
    if (!window.confirm(`Reject this ${money(p.amount)} deposit request? Nothing is credited. This cannot be undone.`)) return;
    if (await act({ action: "rejectDeposit", id: p.id }, "Deposit request rejected.")) onChange?.();
  }
  async function pay(p: AdminPayment) {
    const note = window.prompt(
      `Mark this ${money(p.amount)} withdrawal as paid?\n\nOnly do this after you have sent the money to:\n${p.reference}\n\nOptional: your transfer reference or transaction hash, for your records:`,
      "",
    );
    if (note === null) return;
    if (await act({ action: "payWithdrawal", id: p.id, note }, "Withdrawal marked as paid.")) onChange?.();
  }
  async function refuse(p: AdminPayment) {
    if (!window.confirm(`Reject this ${money(p.amount)} withdrawal and return the money to the customer's balance? This cannot be undone.`)) return;
    if (await act({ action: "rejectWithdrawal", id: p.id }, "Withdrawal rejected. Amount returned to the customer.")) onChange?.();
  }
  return (
    <Table head={["When", ...(showUser ? ["Customer"] : []), "Type", "Amount", "Details", "Status", ""]} empty={payments.length === 0}>
      {payments.map((p) => (
        <tr key={p.id}>
          <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(p.createdAt)}</td>
          {showUser && (
            <td className={`${td} whitespace-nowrap`}>
              {p.userName}
              <span className="block text-xs text-muted">{p.userPhone}</span>
            </td>
          )}
          <td className={`${td} capitalize`}>
            {p.kind}
            {p.method && <span className="block text-xs normal-case text-muted">{p.method}</span>}
          </td>
          <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{money(p.amount)}</td>
          <td className={`${td} max-w-[18rem] whitespace-pre-wrap break-all text-muted`}>
            {p.reference || p.bank || "—"}
            {p.kind === "withdrawal" && p.status === "pending" && p.demoFunded && (
              <span className="mt-1 block font-semibold text-gold">This customer has held demo credits. Check their deposits before paying.</span>
            )}
          </td>
          <td className={td}>
            <Pill value={p.status} />
          </td>
          <td className={`${td} whitespace-nowrap text-right`}>
            {onChange && p.method && p.kind === "deposit" && p.status === "pending" && (
              <span className="inline-flex gap-1.5">
                <button type="button" className={btn} onClick={() => approve(p)}>
                  Approve
                </button>
                <button type="button" className={dangerBtn} onClick={() => reject(p)}>
                  Reject
                </button>
              </span>
            )}
            {onChange && p.method && p.kind === "withdrawal" && p.status === "pending" && (
              <span className="inline-flex gap-1.5">
                <button type="button" className={btn} onClick={() => pay(p)}>
                  Mark paid
                </button>
                <button type="button" className={dangerBtn} onClick={() => refuse(p)}>
                  Reject
                </button>
              </span>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function PaymentsTab() {
  const [kind, setKind] = useState("review");
  const { data, error, reload } = useAdminData<AdminPayment[]>(`view=payments&kind=${kind}`);
  return (
    <>
      <Chips label="Payment type" value={kind} onPick={setKind} options={[["review", "To check"], ["", "All"], ["deposit", "Deposits"], ["withdrawal", "Withdrawals"]]} />
      {data ? <PaymentRows payments={data} showUser onChange={reload} /> : <Loading error={error} />}
      <p className="mt-2 text-xs text-muted">
        Showing the latest 100. Approve a deposit only after the money has arrived: approving credits the customer straight
        away. A withdrawal has already left the customer&apos;s balance: send the money, then mark it paid, or reject it to
        return the amount. Demo top-ups are not payments and are not listed.
      </p>
    </>
  );
}

const METHOD_FIELDS: { id: DepositMethod; name: string; hint: string }[] = [
  { id: "bank", name: "Bank transfer", hint: "Bank name, account name, account number, and anything the customer must put in the transfer note." },
  { id: "wire", name: "Wire transfer", hint: "Beneficiary name and address, bank name and address, account number or IBAN, SWIFT/BIC, and any intermediary bank." },
  { id: "crypto", name: "Crypto", hint: "One line per coin: the coin, the network, and the wallet address. For example: USDT (TRC20): your address." },
];

/** Shrink a chosen picture and return it as a data URL small enough to store with the settings. */
async function readPicture(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG or JPG picture.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("That picture could not be opened. Try another one.");
  const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("That picture could not be opened. Try another one.");
  ctx.fillStyle = "#fff"; // a see-through QR code would vanish on the dark page
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let url = canvas.toDataURL("image/png");
  if (url.length > 350_000) url = canvas.toDataURL("image/jpeg", 0.85);
  if (url.length > 350_000) throw new Error("That picture is too large. Crop it to just the QR code and try again.");
  return url;
}

/** Add, replace or remove the picture customers see with a deposit method. */
function PictureField({ name, value, onChange }: { name: string; value: string; onChange: (image: string) => void }) {
  const [error, setError] = useState("");
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    try {
      onChange(await readPicture(file));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That picture could not be used.");
    }
  }
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-medium text-muted">QR code or picture (optional)</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {value && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={`${name} picture shown to customers`} className="h-28 w-28 rounded-md bg-white object-contain p-1" />
        )}
        <label className="flex h-10 cursor-pointer items-center rounded-md border border-line px-3 text-sm font-semibold hover:border-muted focus-within:outline focus-within:outline-2 focus-within:outline-volt">
          {value ? "Replace picture" : "Upload picture"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} className="sr-only" aria-label={`${name}: ${value ? "replace" : "upload"} picture`} />
        </label>
        {value && (
          <button type="button" onClick={() => onChange("")} className="h-10 rounded-md px-2 text-sm font-medium text-down hover:underline">
            Remove
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-down">
          {error}
        </p>
      )}
      <p className="mt-1.5 text-xs text-muted">Customers see it above the details. Press Save payment methods to publish it.</p>
    </div>
  );
}

/** The paying-in details customers see for each deposit method. */
function MethodsForm({ initial, onSaved }: { initial: MethodSettings; onSaved: () => void }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (id: DepositMethod, patch: Partial<MethodSettings["bank"]>) => setForm((f) => ({ ...f, [id]: { ...f[id], ...patch } }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act({ action: "saveDepositMethods", methods: form }, "Deposit methods saved.");
    setBusy(false);
    if (ok) onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className="text-sm text-muted">
        Customers see these details in their wallet and pay you directly. Check every account number and wallet address
        carefully: money sent to a wrong address cannot be recovered.
      </p>
      {METHOD_FIELDS.map((m) => (
        <fieldset key={m.id} className="relative rounded-lg border border-line bg-surface p-4">
          <legend className="px-1 text-sm font-semibold">{m.name}</legend>
          <label className="mb-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form[m.id].enabled}
              onChange={(e) => set(m.id, { enabled: e.target.checked })}
              className="h-4 w-4 accent-[#c8f53c]"
            />
            Offer this method to customers
          </label>
          <label className="block text-xs font-medium text-muted">
            Payment details shown to customers
            <textarea
              rows={5}
              maxLength={1200}
              value={form[m.id].instructions}
              onChange={(e) => set(m.id, { instructions: e.target.value })}
              className="mt-1 block w-full rounded-md border border-line bg-bg px-3 py-2 text-sm text-ink"
            />
          </label>
          <p className="mt-1.5 text-xs text-muted">{m.hint}</p>
          <PictureField name={m.name} value={form[m.id].image} onChange={(image) => set(m.id, { image })} />
        </fieldset>
      ))}
      <fieldset className="rounded-lg border border-line bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Withdrawals</legend>
        <p className="mb-3 text-xs text-muted">
          Customers enter their own bank or wallet details. Each request appears under Payments, To check, for you to pay.
        </p>
        {(["bank", "crypto"] as const).map((m) => (
          <label key={m} className="mb-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.withdraw[m]}
              onChange={(e) => setForm((f) => ({ ...f, withdraw: { ...f.withdraw, [m]: e.target.checked } }))}
              className="h-4 w-4 accent-[#c8f53c]"
            />
            Allow withdrawals by {m === "bank" ? "bank transfer" : "crypto"}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={busy} className="h-10 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50">
        {busy ? "Saving…" : "Save payment methods"}
      </button>
    </form>
  );
}

function MethodsTab() {
  const { data, error, reload } = useAdminData<MethodSettings>("view=methods");
  return data ? <MethodsForm initial={data} onSaved={reload} /> : <Loading error={error} />;
}

function LogTab() {
  const { data, error } = useAdminData<LogEntry[]>("view=log");
  if (!data) return <Loading error={error} />;
  return (
    <Table head={["When", "Staff", "Action", "Target", "Detail"]} empty={data.length === 0}>
      {data.map((l) => (
        <tr key={l.id}>
          <td className={`${td} whitespace-nowrap text-muted`}>{dateTime(l.at)}</td>
          <td className={`${td} whitespace-nowrap`}>{l.admin}</td>
          <td className={`${td} whitespace-nowrap capitalize`}>{l.action}</td>
          <td className={`${td} break-all`}>{l.target}</td>
          <td className={`${td} text-muted`}>{l.detail}</td>
        </tr>
      ))}
    </Table>
  );
}

/* ---------- Shell ---------- */

const TABS = [
  { id: "overview", label: "Overview", view: OverviewTab },
  { id: "matches", label: "Matches", view: MatchesTab },
  { id: "users", label: "Customers", view: UsersTab },
  { id: "bets", label: "Bets", view: BetsTab },
  { id: "payments", label: "Payments", view: PaymentsTab },
  { id: "methods", label: "Payment methods", view: MethodsTab },
  { id: "log", label: "Activity log", view: LogTab },
];

/** Sign in to the back office with the admin password. */
function AdminLogin({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) return onDone();
      setError((await res.json().catch(() => ({}))).error ?? "Could not sign in. Try again.");
    } catch {
      setError("Connection problem. Try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm rounded-xl border border-line bg-surface p-5">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Back office</h1>
      <label htmlFor="admin-password" className="mb-1.5 mt-4 block text-sm font-medium">
        Admin password
      </label>
      <input
        id="admin-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="h-12 w-full rounded-md border border-line bg-bg px-3 text-base"
      />
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-down/10 px-3 py-2 text-sm text-down">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !password}
        className="mt-4 h-12 w-full rounded-md bg-volt text-base font-bold text-bg hover:bg-volt-dim disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export default function AdminView() {
  const session = useStore((s) => s.session);
  const phoneAdmin = useStore((s) => s.isAdmin);
  const [tab, setTab] = useState("overview");
  // signed in with the admin password, separately from any customer account
  const [pass, setPass] = useState<{ admin: boolean; passwordLogin: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => !cancelled && setPass({ admin: Boolean(d.admin), passwordLogin: Boolean(d.passwordLogin) }))
      .catch(() => !cancelled && setPass({ admin: false, passwordLogin: false }));
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => {});
    setPass((p) => (p ? { ...p, admin: false } : p));
  }

  if (session === "loading" || !pass) return <div className="skeleton h-40 rounded-xl" aria-hidden="true" />;
  const isAdmin = phoneAdmin || pass.admin;
  if (!isAdmin && pass.passwordLogin) return <AdminLogin onDone={() => setPass({ admin: true, passwordLogin: true })} />;
  if (!isAdmin) {
    // the server refuses every admin request from other accounts; this is only the friendly face of that
    return (
      <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center">
        <p className="font-display text-2xl font-bold uppercase">Page not found</p>
        <Link href="/" className="mt-3 inline-block text-sm font-semibold text-volt hover:underline">
          Back to sports
        </Link>
      </div>
    );
  }

  const View = TABS.find((t) => t.id === tab)!.view;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Back office</h1>
        {pass.admin && (
          <button type="button" className={btn} onClick={signOut}>
            Sign out of back office
          </button>
        )}
      </div>
      <div role="tablist" aria-label="Back office sections" className="no-scrollbar mb-5 flex gap-1 relative overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px h-11 shrink-0 border-b-2 px-4 text-sm font-semibold transition-colors ${
              tab === t.id ? "border-volt text-volt" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <View />
    </>
  );
}
