"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { dateTime, money, oddsText } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import MatchesTab from "./AdminMatches";
import Icon, { type IconName } from "./Icon";
import Toasts from "./Toasts";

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
  email: { mode: "on" | "log" | "off"; via: "mailbox" | "resend" | null; from: string | null };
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
  methodsOn: { deposit: number; withdraw: number };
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
const inp = "mt-1 block h-10 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink";
const primaryBtn = "h-10 shrink-0 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";
const secondaryBtn = "h-10 shrink-0 rounded-md border border-line px-4 text-sm font-semibold text-ink hover:border-muted disabled:opacity-50";
type Go = (tab: string) => void;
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

/** Shows how mail is sent and lets staff send themselves a test message. */
function EmailCard({ email }: { email: Overview["email"] }) {
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await act({ action: "testEmail", to }, `Test email sent to ${to}. Check the inbox, and the spam folder.`);
    setBusy(false);
  }
  const on = email.mode === "on";
  return (
    <section aria-labelledby="email-check" className="rounded-lg border border-line bg-surface p-4">
      <h2 id="email-check" className="text-sm font-semibold">
        Email {on ? <span className="text-up">· on</span> : <span className="text-down">· off</span>}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {on
          ? `Verification codes and password resets are sent from ${email.from ?? "the site"}${email.via === "mailbox" ? " through your mailbox" : ""}.`
          : "Nothing is sent. Add SMTP_HOST, SMTP_USER and SMTP_PASSWORD in Vercel, then redeploy."}
      </p>
      {on && (
        <form onSubmit={send} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-48 flex-1 text-xs font-medium text-muted">
            Send a test to
            <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@example.com" className={inp} />
          </label>
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Sending…" : "Send test"}
          </button>
        </form>
      )}
    </section>
  );
}

function OverviewTab({ go }: { go: Go }) {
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
      {(data.methodsOn.deposit === 0 || data.methodsOn.withdraw === 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-down/50 bg-down/10 p-4">
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">
              Customers cannot {data.methodsOn.deposit === 0 && data.methodsOn.withdraw === 0 ? "deposit or withdraw" : data.methodsOn.deposit === 0 ? "deposit" : "withdraw"} yet.
            </span>{" "}
            <span className="text-muted">Switch on at least one method, with your payment details, in Payment methods.</span>
          </p>
          <button type="button" className={btn} onClick={() => go("methods")}>
            Open payment methods
          </button>
        </div>
      )}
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
      <section aria-label="Waiting for you" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ["payments", "card", "Deposits to check", String(data.depositsToReview.count), money(data.depositsToReview.total), data.depositsToReview.count > 0],
            ["payments", "wallet", "Withdrawals to pay", String(data.pendingWithdrawals.count), money(data.pendingWithdrawals.total), data.pendingWithdrawals.count > 0],
            ["matches", "trophy", "Matches", "Add or settle", "Your own matches and fight results", false],
            ["users", "users", "Customers", String(data.users.total), `${data.users.newToday} new today`, false],
          ] as [string, IconName, string, string, string, boolean][]
        ).map(([tab, icon, label, value, note, alert]) => (
          <button
            key={label}
            type="button"
            onClick={() => go(tab)}
            className={`flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:border-muted ${alert ? "border-gold/60 bg-gold/10" : "border-line bg-surface"}`}
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${alert ? "bg-gold/20 text-gold" : "bg-surface-3 text-volt"}`}>
              <Icon name={icon} size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
              <span className="block truncate font-display text-xl font-bold tabular-nums">{value}</span>
              <span className="block truncate text-xs text-muted">{note}</span>
            </span>
            <Icon name="chevron" size={18} className="shrink-0 text-muted" />
          </button>
        ))}
      </section>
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

      <EmailCard email={data.email} />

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

/** Create a customer, or edit one's name, mobile number and email. */
function UserForm({ user, onDone, onCancel }: { user?: AdminUser; onDone: (id: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = user
      ? await act({ action: "updateUser", id: user.id, user: { name, phone, email } }, "Customer details saved.")
      : await act({ action: "createUser", user: { name, phone, email, password } }, "Customer account created.");
    setBusy(false);
    if (result) onDone(user?.id ?? (result as { id: string }).id);
  }

  return (
    <form onSubmit={submit} className="rounded-lg border border-line bg-surface p-4">
      <h3 className="mb-3 text-sm font-semibold">{user ? "Edit details" : "New customer"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Full name
          <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={inp} />
        </label>
        <label className="text-xs font-medium text-muted">
          Mobile number, with country code
          <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 202 555 0123" autoComplete="off" className={inp} />
        </label>
        <label className="text-xs font-medium text-muted">
          Email address (optional)
          <input type="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className={inp} />
        </label>
        {!user && (
          <label className="text-xs font-medium text-muted">
            Starting password, at least 8 characters
            <input required minLength={8} maxLength={200} type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" className={inp} />
          </label>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        {user
          ? "They log in with the mobile number. An email you set here counts as verified: whoever controls that address can reset this account's password, so confirm the customer's identity first."
          : "The customer logs in with the mobile number and this password. Tell them to change it after their first login."}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {busy ? "Saving…" : user ? "Save details" : "Create customer"}
        </button>
        <button type="button" className={`${btn} h-10`} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function UserPanel({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, reload } = useAdminData<UserDetail>(`view=user&id=${encodeURIComponent(id)}`);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"" | "edit" | "password">("");
  const [newPassword, setNewPassword] = useState("");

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
  async function resetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Change the password for ${u.name}? They will be signed out everywhere and must log in with the new one.`)) return;
    if (await act({ action: "setPassword", id: u.id, password: newPassword }, "Password changed. The customer has been signed out.")) {
      setNewPassword("");
      setMode("");
    }
  }
  async function remove() {
    if (!window.confirm(`Delete ${u.name} (${u.phone})?\n\nThe account, its bets and its transactions are removed for good. This cannot be undone.\n\nAccounts that have deposited or withdrawn real money cannot be deleted: suspend those instead.`)) return;
    if (await act({ action: "deleteUser", id: u.id }, "Customer deleted.")) onBack();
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
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} aria-expanded={mode === "edit"} onClick={() => setMode(mode === "edit" ? "" : "edit")}>
            Edit details
          </button>
          <button type="button" className={btn} aria-expanded={mode === "password"} onClick={() => setMode(mode === "password" ? "" : "password")}>
            Reset password
          </button>
          <button type="button" className={u.blocked ? btn : dangerBtn} onClick={block}>
            {u.blocked ? "Restore account" : "Suspend account"}
          </button>
          <button type="button" className={dangerBtn} onClick={remove}>
            Delete
          </button>
        </div>
      </div>

      {mode === "edit" && (
        <UserForm
          user={u}
          onCancel={() => setMode("")}
          onDone={() => {
            setMode("");
            reload();
          }}
        />
      )}
      {mode === "password" && (
        <form onSubmit={resetPassword} className="rounded-lg border border-line bg-surface p-4">
          <h3 className="mb-1 text-sm font-semibold">Reset password</h3>
          <p className="mb-3 text-xs text-muted">
            For a customer who is locked out. Confirm their identity first, then give them this password and ask them to change it.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-48 flex-1 text-xs font-medium text-muted">
              New password, at least 8 characters
              <input required minLength={8} maxLength={200} type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="off" className={inp} />
            </label>
            <button type="submit" className={primaryBtn}>
              Change password
            </button>
          </div>
        </form>
      )}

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
  const [creating, setCreating] = useState(false);
  const { data, error, reload } = useAdminData<AdminUser[]>(`view=users&q=${encodeURIComponent(search)}`);

  if (selected) {
    return (
      <UserPanel
        id={selected}
        onBack={() => {
          setSelected(null);
          reload();
        }}
      />
    );
  }
  return (
    <>
      {creating ? (
        <div className="mb-4">
          <UserForm
            onCancel={() => setCreating(false)}
            onDone={(id) => {
              setCreating(false);
              setSelected(id);
            }}
          />
        </div>
      ) : (
        <div className="mb-3 flex justify-end">
          <button type="button" className={primaryBtn} onClick={() => setCreating(true)}>
            New customer
          </button>
        </div>
      )}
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

/* ---------- Notifications ---------- */

interface NotifyView {
  settings: { staff: string[]; admin: Record<string, boolean>; customer: Record<string, boolean>; live: Record<string, boolean>; bigBet: number; bigWin: number };
  staffEvents: Record<string, string>;
  customerEvents: Record<string, string>;
  liveEvents: Record<string, string>;
  mailbox: string | null;
  telegram: { connected: boolean; chats: number };
}

function NotifyForm({ initial, onSaved }: { initial: NotifyView; onSaved: () => void }) {
  const [staff, setStaff] = useState(initial.settings.staff.join(", "));
  const [admin, setAdmin] = useState(initial.settings.admin);
  const [customer, setCustomer] = useState(initial.settings.customer);
  const [live, setLive] = useState(initial.settings.live);
  const [bigBet, setBigBet] = useState(String(initial.settings.bigBet));
  const [bigWin, setBigWin] = useState(String(initial.settings.bigWin));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act(
      { action: "saveNotifications", settings: { staff, admin, customer, live, bigBet: Number(bigBet), bigWin: Number(bigWin) } },
      "Notification settings saved.",
    );
    setBusy(false);
    if (ok) onSaved();
  }

  const box = "h-4 w-4 shrink-0 accent-[#c8f53c]";
  const amount = (value: string, set: (v: string) => void, label: string) => (
    <label className="ml-6 mt-1 flex items-center gap-2 text-xs text-muted">
      {label} $
      <input
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        value={value}
        onChange={(e) => set(e.target.value)}
        className="h-8 w-28 rounded-md border border-line bg-bg px-2 text-sm text-ink"
      />
    </label>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset className="rounded-lg border border-line bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Staff alerts</legend>
        <label className="block text-xs font-medium text-muted">
          Send alerts to
          <input
            value={staff}
            onChange={(e) => setStaff(e.target.value)}
            placeholder={initial.mailbox ?? "you@example.com"}
            autoComplete="off"
            className={inp}
          />
        </label>
        <p className="mb-3 mt-1.5 text-xs text-muted">
          Up to 5 addresses, separated by commas. Leave empty to use the site mailbox{initial.mailbox ? ` (${initial.mailbox})` : ""}.
        </p>
        {Object.entries(initial.staffEvents).map(([id, text]) => (
          <div key={id} className="mb-2">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={admin[id] ?? false} onChange={(e) => setAdmin((a) => ({ ...a, [id]: e.target.checked }))} className={`${box} mt-0.5`} />
              {text}
            </label>
            {id === "bigBet" && admin.bigBet && amount(bigBet, setBigBet, "Stake of at least")}
            {id === "bigWin" && admin.bigWin && amount(bigWin, setBigWin, "Win of at least")}
          </div>
        ))}
      </fieldset>
      <TelegramBox telegram={initial.telegram} liveEvents={initial.liveEvents} live={live} setLive={setLive} box={box} />
      <fieldset className="rounded-lg border border-line bg-surface p-4">
        <legend className="px-1 text-sm font-semibold">Customer emails</legend>
        <p className="mb-3 text-xs text-muted">
          Apart from the welcome email, these only go to customers who have verified their email address. A
          &ldquo;password changed&rdquo; email is always sent, for safety.
        </p>
        {Object.entries(initial.customerEvents).map(([id, text]) => (
          <label key={id} className="mb-2 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={customer[id] ?? false} onChange={(e) => setCustomer((c) => ({ ...c, [id]: e.target.checked }))} className={`${box} mt-0.5`} />
            {text}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={busy} className={primaryBtn}>
        {busy ? "Saving…" : "Save notifications"}
      </button>
    </form>
  );
}

function TelegramBox({
  telegram,
  liveEvents,
  live,
  setLive,
  box,
}: {
  telegram: NotifyView["telegram"];
  liveEvents: Record<string, string>;
  live: Record<string, boolean>;
  setLive: (fn: (l: Record<string, boolean>) => Record<string, boolean>) => void;
  box: string;
}) {
  const [busy, setBusy] = useState<"" | "detect" | "test">("");
  const connected = telegram.connected;
  const reach = telegram.chats > 0;

  async function detect() {
    setBusy("detect");
    const res = (await act({ action: "detectTelegram" }, "Chat detected. Alerts will come to Telegram.")) as { chats?: string[] } | null;
    if (res && res.chats) actions.toast(`Connected to: ${res.chats.join(", ")}`, "success");
    setBusy("");
  }
  async function test() {
    setBusy("test");
    await act({ action: "testTelegram" }, "Test sent. Check your Telegram.");
    setBusy("");
  }

  return (
    <fieldset className="rounded-lg border border-line bg-surface p-4">
      <legend className="px-1 text-sm font-semibold">
        Telegram {connected ? reach ? <span className="text-up">· connected</span> : <span className="text-down">· no chat yet</span> : <span className="text-down">· off</span>}
      </legend>
      {!connected ? (
        <p className="text-xs text-muted">
          Get instant alerts in Telegram. In Telegram, open <b>@BotFather</b>, send <code>/newbot</code>, and copy the token it gives you.
          Add it in cPanel → Setup Node.js App as <code>TELEGRAM_BOT_TOKEN</code>, then restart the app. This section will then let you connect your chat.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {reach
              ? `Alerts reach ${telegram.chats} Telegram chat${telegram.chats > 1 ? "s" : ""}. Add more people by having them message the bot, then press Detect.`
              : "Almost there: in Telegram, send your bot a message (say “hi”), then press Detect my chat."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={detect} disabled={busy !== ""} className={secondaryBtn}>
              {busy === "detect" ? "Detecting…" : "Detect my chat"}
            </button>
            {reach && (
              <button type="button" onClick={test} disabled={busy !== ""} className={secondaryBtn}>
                {busy === "test" ? "Sending…" : "Send test"}
              </button>
            )}
          </div>
          <p className="mb-2 mt-4 text-xs font-medium text-muted">Live activity feed — pinged to Telegram as it happens:</p>
          {Object.entries(liveEvents).map(([id, text]) => (
            <label key={id} className="mb-2 flex items-start gap-2 text-sm">
              <input type="checkbox" checked={live[id] ?? false} onChange={(e) => setLive((l) => ({ ...l, [id]: e.target.checked }))} className={`${box} mt-0.5`} />
              {text}
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}

function NotifyTab() {
  const { data, error, reload } = useAdminData<NotifyView>("view=notifications");
  return data ? <NotifyForm initial={data} onSaved={reload} /> : <Loading error={error} />;
}

/* ---------- Casino ---------- */

interface CasinoView {
  settings: { enabled: boolean; houseEdgePct: number; minBet: number; maxBet: number };
  stats: { bets: number; staked: number; paid: number; profit: number };
  whot: { enabled: boolean; houseEdgePct: number; minBet: number; maxBet: number };
}

function CasinoForm({ initial, onSaved }: { initial: CasinoView; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(initial.settings.enabled);
  const [edge, setEdge] = useState(String(initial.settings.houseEdgePct));
  const [minBet, setMinBet] = useState(String(initial.settings.minBet));
  const [maxBet, setMaxBet] = useState(String(initial.settings.maxBet));
  const [busy, setBusy] = useState(false);
  const s = initial.stats;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act(
      { action: "saveCasino", settings: { enabled, houseEdgePct: Number(edge), minBet: Number(minBet), maxBet: Number(maxBet) } },
      "Casino settings saved.",
    );
    setBusy(false);
    if (ok) onSaved();
  }

  const num = "h-10 w-32 rounded-md border border-line bg-bg px-3 text-sm text-ink";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Casino bets", value: s.bets.toLocaleString() },
          { label: "Staked", value: `$${s.staked.toLocaleString()}` },
          { label: "Paid out", value: `$${s.paid.toLocaleString()}` },
          { label: "House profit", value: `$${s.profit.toLocaleString()}` },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border border-line bg-surface p-3">
            <p className="text-xs text-muted">{c.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{c.value}</p>
          </div>
        ))}
      </div>
      <form onSubmit={save} className="rounded-lg border border-line bg-surface p-4 space-y-4">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-[#c8f53c]" />
          Casino open to customers
        </label>
        <div className="flex flex-wrap gap-5">
          <label className="text-xs font-medium text-muted">House edge (%)
            <input type="number" min={0} max={20} step={0.5} value={edge} onChange={(e) => setEdge(e.target.value)} className={`${num} mt-1 block`} />
          </label>
          <label className="text-xs font-medium text-muted">Minimum bet ($)
            <input type="number" min={1} step={1} value={minBet} onChange={(e) => setMinBet(e.target.value)} className={`${num} mt-1 block`} />
          </label>
          <label className="text-xs font-medium text-muted">Maximum bet ($)
            <input type="number" min={1} step={1} value={maxBet} onChange={(e) => setMaxBet(e.target.value)} className={`${num} mt-1 block`} />
          </label>
        </div>
        <p className="text-xs text-muted">House edge is the casino&rsquo;s long-run cut. 2% means players get back about 98% over time; raise it to earn more per bet, lower it to be more generous.</p>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Saving…" : "Save casino settings"}</button>
      </form>
    </div>
  );
}

function WhotForm({ initial, onSaved }: { initial: CasinoView["whot"]; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [edge, setEdge] = useState(String(initial.houseEdgePct));
  const [minBet, setMinBet] = useState(String(initial.minBet));
  const [maxBet, setMaxBet] = useState(String(initial.maxBet));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act(
      { action: "saveWhot", settings: { enabled, houseEdgePct: Number(edge), minBet: Number(minBet), maxBet: Number(maxBet) } },
      "Whot settings saved.",
    );
    setBusy(false);
    if (ok) onSaved();
  }

  const num = "h-10 w-32 rounded-md border border-line bg-bg px-3 text-sm text-ink";
  return (
    <form onSubmit={save} className="rounded-lg border border-line bg-surface p-4 space-y-4">
      <h3 className="font-display text-lg font-bold">Whot (card game)</h3>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-[#c8f53c]" />
        Whot open to customers
      </label>
      <div className="flex flex-wrap gap-5">
        <label className="text-xs font-medium text-muted">House edge (%)
          <input type="number" min={0} max={20} step={0.5} value={edge} onChange={(e) => setEdge(e.target.value)} className={`${num} mt-1 block`} />
        </label>
        <label className="text-xs font-medium text-muted">Minimum bet ($)
          <input type="number" min={1} step={1} value={minBet} onChange={(e) => setMinBet(e.target.value)} className={`${num} mt-1 block`} />
        </label>
        <label className="text-xs font-medium text-muted">Maximum bet ($)
          <input type="number" min={1} step={1} value={maxBet} onChange={(e) => setMaxBet(e.target.value)} className={`${num} mt-1 block`} />
        </label>
      </div>
      <p className="text-xs text-muted">
        A winning game pays 2× the stake less the house edge (3% → 1.94×). Because Whot is a game of skill, the edge holds
        against average play — a sharp player wins a little more, a weak one a little less. Whot stakes and wins are
        counted in the casino totals above.
      </p>
      <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Saving…" : "Save Whot settings"}</button>
    </form>
  );
}

function CasinoTab() {
  const { data, error, reload } = useAdminData<CasinoView>("view=casino");
  return data ? (
    <div className="space-y-6">
      <CasinoForm initial={data} onSaved={reload} />
      <WhotForm initial={data.whot} onSaved={reload} />
    </div>
  ) : (
    <Loading error={error} />
  );
}

/* ---------- Racing ---------- */

interface RacingView {
  settings: { enabled: boolean; marginPct: number; field: number; minBet: number; maxBet: number };
  stats: { bets: number; staked: number; paid: number; profit: number };
}

function RacingForm({ initial, onSaved }: { initial: RacingView; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(initial.settings.enabled);
  const [margin, setMargin] = useState(String(initial.settings.marginPct));
  const [fieldSize, setFieldSize] = useState(String(initial.settings.field));
  const [minBet, setMinBet] = useState(String(initial.settings.minBet));
  const [maxBet, setMaxBet] = useState(String(initial.settings.maxBet));
  const [busy, setBusy] = useState(false);
  const s = initial.stats;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await act(
      { action: "saveRacing", settings: { enabled, marginPct: Number(margin), field: Number(fieldSize), minBet: Number(minBet), maxBet: Number(maxBet) } },
      "Racing settings saved.",
    );
    setBusy(false);
    if (ok) onSaved();
  }

  const num = "h-10 w-32 rounded-md border border-line bg-bg px-3 text-sm text-ink";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Racing bets", value: s.bets.toLocaleString() },
          { label: "Staked", value: `$${s.staked.toLocaleString()}` },
          { label: "Paid out", value: `$${s.paid.toLocaleString()}` },
          { label: "House profit", value: `$${s.profit.toLocaleString()}` },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border border-line bg-surface p-3">
            <p className="text-xs text-muted">{c.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{c.value}</p>
          </div>
        ))}
      </div>
      <form onSubmit={save} className="rounded-lg border border-line bg-surface p-4 space-y-4">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-[#c8f53c]" />
          Racing open to customers
        </label>
        <div className="flex flex-wrap gap-5">
          <label className="text-xs font-medium text-muted">Margin (%)
            <input type="number" min={0} max={30} step={0.5} value={margin} onChange={(e) => setMargin(e.target.value)} className={`${num} mt-1 block`} />
          </label>
          <label className="text-xs font-medium text-muted">Runners per race
            <input type="number" min={6} max={12} step={1} value={fieldSize} onChange={(e) => setFieldSize(e.target.value)} className={`${num} mt-1 block`} />
          </label>
          <label className="text-xs font-medium text-muted">Minimum bet ($)
            <input type="number" min={1} step={1} value={minBet} onChange={(e) => setMinBet(e.target.value)} className={`${num} mt-1 block`} />
          </label>
          <label className="text-xs font-medium text-muted">Maximum bet ($)
            <input type="number" min={1} step={1} value={maxBet} onChange={(e) => setMaxBet(e.target.value)} className={`${num} mt-1 block`} />
          </label>
        </div>
        <p className="text-xs text-muted">Margin is the house&rsquo;s built-in edge across the field: 6% means the odds pay out about 94% over time.</p>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Saving…" : "Save racing settings"}</button>
      </form>
    </div>
  );
}

function RacingTab() {
  const { data, error, reload } = useAdminData<RacingView>("view=racing");
  return data ? <RacingForm initial={data} onSaved={reload} /> : <Loading error={error} />;
}

/* ---------- Shell ---------- */

const TABS: { id: string; label: string; icon: IconName; view: (props: { go: Go }) => React.ReactNode }[] = [
  { id: "overview", label: "Dashboard", icon: "dashboard", view: OverviewTab },
  { id: "matches", label: "Matches", icon: "trophy", view: MatchesTab },
  { id: "users", label: "Customers", icon: "users", view: UsersTab },
  { id: "bets", label: "Bets", icon: "bets", view: BetsTab },
  { id: "payments", label: "Payments", icon: "wallet", view: PaymentsTab },
  { id: "methods", label: "Payment methods", icon: "card", view: MethodsTab },
  { id: "casino", label: "Casino", icon: "casino", view: CasinoTab },
  { id: "racing", label: "Racing", icon: "horse", view: RacingTab },
  { id: "notifications", label: "Notifications", icon: "bell", view: NotifyTab },
  { id: "log", label: "Activity log", icon: "history", view: LogTab },
];

const Brand = () => (
  <span className="flex items-center gap-2">
    <span className="font-display text-2xl font-bold uppercase leading-none tracking-wide">
      <span className="rounded bg-volt px-1.5 text-bg">ES</span> Bet
    </span>
    <span className="rounded border border-line px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-muted">Admin</span>
  </span>
);

/** A page of its own for the sign-in form and the "not found" notice. */
function Standalone({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-10">
      <Brand />
      <div className="w-full max-w-sm">{children}</div>
      <Link href="/" className="text-sm font-semibold text-muted hover:text-ink">
        Back to the site
      </Link>
      <Toasts />
    </main>
  );
}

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
    <form onSubmit={submit} className="rounded-xl border border-line bg-surface p-5">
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

/** The menu: the same list in the desktop side bar and in the phone drawer. */
function SideNav({ tab, waiting, onPick, onSignOut }: { tab: string; waiting: number; onPick: Go; onSignOut?: () => void }) {
  const item = "flex h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors";
  return (
    <>
      <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
        <Brand />
      </div>
      <nav aria-label="Back office" className="thin-scrollbar flex-1 space-y-1 overflow-y-auto p-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => onPick(t.id)}
            className={`${item} ${tab === t.id ? "bg-volt text-bg" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
          >
            <Icon name={t.icon} size={20} />
            <span className="flex-1 text-left">{t.label}</span>
            {t.id === "payments" && waiting > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-live px-1.5 text-[11px] font-bold text-white tabular-nums">
                {waiting}
                <span className="sr-only"> waiting</span>
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="shrink-0 space-y-1 border-t border-line p-3">
        <Link href="/" className={`${item} text-muted hover:bg-surface-2 hover:text-ink`}>
          <Icon name="external" size={20} />
          View the site
        </Link>
        {onSignOut && (
          <button type="button" onClick={onSignOut} className={`${item} text-muted hover:bg-surface-2 hover:text-ink`}>
            <Icon name="logout" size={20} />
            Sign out
          </button>
        )}
      </div>
    </>
  );
}

const tabFromUrl = () => {
  const id = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return TABS.some((t) => t.id === id) ? id : "overview";
};

export default function AdminView() {
  const session = useStore((s) => s.session);
  const phoneAdmin = useStore((s) => s.isAdmin);
  const [tab, setTab] = useState(tabFromUrl);
  const [menu, setMenu] = useState(false);
  // signed in with the admin password, separately from any customer account
  const [pass, setPass] = useState<{ admin: boolean; passwordLogin: boolean } | null>(null);
  const isAdmin = phoneAdmin || Boolean(pass?.admin);
  const { data: counts } = useAdminData<{ payments: number }>(isAdmin ? `view=badges&at=${tab}` : "view=none");

  useEffect(() => {
    actions.hydrate(); // a staff member signed in to their customer account
    let cancelled = false;
    fetch("/api/admin/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => !cancelled && setPass({ admin: Boolean(d.admin), passwordLogin: Boolean(d.passwordLogin) }))
      .catch(() => !cancelled && setPass({ admin: false, passwordLogin: false }));
    return () => {
      cancelled = true;
    };
  }, []);

  // the phone menu: Escape closes it, and the page behind does not scroll
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menu]);

  const go: Go = (id) => {
    setTab(id);
    setMenu(false);
    window.history.replaceState(null, "", `#${id}`); // a refresh stays on this section
    window.scrollTo(0, 0);
  };

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => {});
    setMenu(false);
    setPass((p) => (p ? { ...p, admin: false } : p));
  }

  if (session === "loading" || !pass) {
    return (
      <Standalone>
        <div className="skeleton h-40 rounded-xl" aria-hidden="true" />
      </Standalone>
    );
  }
  if (!isAdmin && pass.passwordLogin) {
    return (
      <Standalone>
        <AdminLogin onDone={() => setPass({ admin: true, passwordLogin: true })} />
      </Standalone>
    );
  }
  if (!isAdmin) {
    // the server refuses every admin request from other accounts; this is only the friendly face of that
    return (
      <Standalone>
        <p className="rounded-lg border border-line bg-surface px-4 py-12 text-center font-display text-2xl font-bold uppercase">Page not found</p>
      </Standalone>
    );
  }

  const current = TABS.find((t) => t.id === tab) ?? TABS[0];
  const View = current.view;
  const nav = <SideNav tab={current.id} waiting={counts?.payments ?? 0} onPick={go} onSignOut={pass.admin ? signOut : undefined} />;
  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-line bg-surface lg:flex">{nav}</aside>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setMenu(false)} className="absolute inset-0 animate-fade bg-black/70" />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] animate-slide flex-col border-r border-line bg-surface pb-[env(safe-area-inset-bottom)]">
            {nav}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/95 px-3 backdrop-blur sm:px-6">
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={menu}
          onClick={() => setMenu(true)}
          className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-2 lg:hidden"
        >
          <Icon name="menu" size={24} />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-display text-2xl font-bold uppercase tracking-wide">{current.label}</h1>
        {(counts?.payments ?? 0) > 0 && current.id !== "payments" && (
          <button type="button" onClick={() => go("payments")} className="flex h-9 shrink-0 items-center gap-2 rounded-md border border-gold/60 bg-gold/10 px-3 text-sm font-semibold text-gold">
            {counts?.payments} <span className="hidden sm:inline">payments</span> to check
          </button>
        )}
      </header>
      <main id="main" className="mx-auto max-w-7xl px-3 py-5 sm:px-6">
        <View go={go} />
      </main>
      <Toasts />
    </div>
  );
}
