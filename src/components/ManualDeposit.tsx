"use client";

import { useEffect, useState } from "react";
import { dateTime, money } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import { track } from "@/lib/track";

interface Method {
  id: "bank" | "wire" | "crypto";
  name: string;
  instructions: string;
  image: string;
}
interface PayRequest {
  id: string;
  kind: string;
  method: string;
  amount: number;
  status: string;
  createdAt: number;
}
interface Options {
  limits: { min: number; max: number };
  methods: Method[];
  withdraw: { min: number; max: number; methods: { id: "bank" | "crypto"; name: string }[] };
  requests: PayRequest[];
}
interface FormError {
  error: string;
  field?: string;
}

const field =
  "h-12 w-full rounded-md border border-line bg-bg px-3 text-base placeholder:text-muted/60 aria-[invalid=true]:border-down";
const primary =
  "h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:cursor-not-allowed disabled:opacity-40";
const step = "text-xs font-semibold uppercase tracking-wide text-muted";
const STATUS: Record<string, Record<string, [string, string]>> = {
  deposit: { pending: ["Being checked", "text-gold"], successful: ["Credited", "text-up"], failed: ["Not approved", "text-down"] },
  withdrawal: { pending: ["Being processed", "text-gold"], successful: ["Paid", "text-up"], failed: ["Not approved, returned", "text-down"] },
};

async function send(body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch("/api/payments/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: "Connection problem. Check your network and try again." } };
  }
}

function Tabs<T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; name: string }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          onClick={() => onPick(o.id)}
          className={`h-10 rounded-md px-1 text-sm font-semibold transition-colors ${
            o.id === value ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"
          }`}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  numeric,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error: FormError | null;
  hint?: string;
  numeric?: boolean;
}) {
  return (
    <div>
      <label htmlFor={`pay-${id}`} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={`pay-${id}`}
        autoComplete="off"
        inputMode={numeric ? "numeric" : undefined}
        maxLength={120}
        value={value}
        onChange={(e) => onChange(numeric ? e.target.value.replace(/\D/g, "").slice(0, 7) : e.target.value)}
        aria-invalid={error?.field === id || undefined}
        className={`${field} ${numeric ? "font-semibold tabular-nums" : ""}`}
      />
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const ErrorNote = ({ error }: { error: FormError | null }) =>
  error ? (
    <p role="alert" className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">
      {error.error}
    </p>
  ) : null;

function DepositForm({ options, onDone }: { options: Options; onDone: (data: Record<string, unknown>) => void }) {
  const [methodId, setMethodId] = useState(options.methods[0].id);
  const [amount, setAmount] = useState("50");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [copied, setCopied] = useState(false);
  const method = options.methods.find((m) => m.id === methodId) ?? options.methods[0];

  async function copy() {
    try {
      await navigator.clipboard.writeText(method.instructions);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await send({ method: method.id, amount: Number(amount), reference });
    setBusy(false);
    if (!ok) return setError({ error: String(data.error ?? "Could not send your request. Try again."), field: data.field as string });
    setReference("");
    actions.toast("Request received. We will credit your balance once the payment arrives.", "success");
    onDone(data);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Tabs label="Payment method" options={options.methods} value={method.id} onPick={(id) => (setMethodId(id), setError(null))} />
      <div className="rounded-md border border-line bg-bg p-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className={step}>1. Send your payment to</p>
          <button type="button" onClick={copy} className="h-8 shrink-0 rounded-md border border-line px-2.5 text-xs font-semibold hover:border-muted">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {method.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={method.image}
            alt={method.id === "crypto" ? "QR code for the wallet address below" : `${method.name} payment details`}
            className="mx-auto mb-3 max-h-64 w-full max-w-64 rounded-lg bg-white object-contain p-2"
          />
        )}
        <p className="whitespace-pre-wrap break-words text-sm">{method.instructions}</p>
      </div>
      <p className={step}>2. Tell us what you sent</p>
      <Field
        id="amount"
        label="Amount sent ($)"
        value={amount}
        onChange={setAmount}
        error={error}
        numeric
        hint={`Between ${money(options.limits.min)} and ${money(options.limits.max)}.`}
      />
      <Field
        id="reference"
        label={method.id === "crypto" ? "Transaction hash (TxID)" : "Sender name or transfer reference"}
        value={reference}
        onChange={setReference}
        error={error}
        hint="We use this to match your payment to your account."
      />
      <ErrorNote error={error} />
      <button type="submit" disabled={busy || !amount || reference.trim().length < 3} className={primary}>
        {busy ? "Sending…" : `I have sent ${money(Number(amount) || 0)}`}
      </button>
      <p className="text-xs text-muted">
        Your balance is credited after we confirm the payment has arrived. Only submit once you have paid.
      </p>
    </form>
  );
}

function WithdrawForm({ options, onDone }: { options: Options; onDone: (data: Record<string, unknown>) => void }) {
  const balance = useStore((s) => s.balance);
  const [methodId, setMethodId] = useState(options.withdraw.methods[0].id);
  const [amount, setAmount] = useState("");
  const [bank, setBank] = useState({ accountName: "", bankName: "", accountNumber: "", extra: "" });
  const [crypto, setCrypto] = useState({ network: "", address: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const method = options.withdraw.methods.find((m) => m.id === methodId) ?? options.withdraw.methods[0];
  const pending = options.requests.some((r) => r.kind === "withdrawal" && r.status === "pending");
  const filled =
    method.id === "bank"
      ? bank.accountName.trim() && bank.bankName.trim() && bank.accountNumber.trim()
      : crypto.network.trim() && crypto.address.trim();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const target = method.id === "bank" ? `${bank.bankName}, account ${bank.accountNumber}` : `${crypto.network} wallet ${crypto.address}`;
    if (!window.confirm(`Withdraw ${money(Number(amount) || 0)} to ${target}?\n\nCheck the details: a payment sent to the wrong account or address cannot be recovered.`)) return;
    setBusy(true);
    setError(null);
    const { ok, data } = await send({ kind: "withdrawal", method: method.id, amount: Number(amount), ...(method.id === "bank" ? bank : crypto) });
    setBusy(false);
    if (!ok) return setError({ error: String(data.error ?? "The withdrawal could not be requested. Try again."), field: data.field as string });
    setAmount("");
    actions.toast("Withdrawal requested. We will send it to you shortly.", "success");
    onDone(data);
  }

  if (pending) {
    return (
      <p className="rounded-md border border-line bg-bg px-3 py-4 text-sm text-muted">
        You have a withdrawal being processed. You can request another once it is paid.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Tabs label="Withdrawal method" options={options.withdraw.methods} value={method.id} onPick={(id) => (setMethodId(id), setError(null))} />
      {method.id === "bank" ? (
        <>
          <Field id="accountName" label="Name on the account" value={bank.accountName} onChange={(v) => setBank({ ...bank, accountName: v })} error={error} hint="The account must be in your own name." />
          <Field id="bankName" label="Bank name" value={bank.bankName} onChange={(v) => setBank({ ...bank, bankName: v })} error={error} />
          <Field id="accountNumber" label="Account number or IBAN" value={bank.accountNumber} onChange={(v) => setBank({ ...bank, accountNumber: v })} error={error} />
          <Field id="extra" label="SWIFT / BIC or routing number (if your bank needs one)" value={bank.extra} onChange={(v) => setBank({ ...bank, extra: v })} error={error} />
        </>
      ) : (
        <>
          <Field id="network" label="Coin and network" value={crypto.network} onChange={(v) => setCrypto({ ...crypto, network: v })} error={error} hint="For example: USDT (TRC20) or BTC." />
          <Field id="address" label="Your wallet address" value={crypto.address} onChange={(v) => setCrypto({ ...crypto, address: v })} error={error} hint="Paste it rather than typing. The address must match the network above." />
        </>
      )}
      <Field
        id="amount"
        label="Amount ($)"
        value={amount}
        onChange={setAmount}
        error={error}
        numeric
        hint={`Available: ${money(balance)}. Between ${money(options.withdraw.min)} and ${money(options.withdraw.max)}. Free bets cannot be withdrawn.`}
      />
      <ErrorNote error={error} />
      <button type="submit" disabled={busy || !amount || !filled} className={primary}>
        {busy ? "Sending…" : `Withdraw ${money(Number(amount) || 0)}`}
      </button>
      <p className="text-xs text-muted">The amount leaves your balance now and is sent to you once our team has processed it.</p>
    </form>
  );
}

/** Shown when staff have not switched on any method yet. */
function Unavailable({ what }: { what: string }) {
  return (
    <div className="rounded-md border border-line bg-bg px-4 py-6 text-center">
      <p className="text-sm font-medium">{what} are not open yet</p>
      <p className="mt-1 text-sm text-muted">
        Please check back soon, or email{" "}
        <a href="mailto:support@esbet.online" className="font-semibold text-ink underline hover:text-volt">
          support@esbet.online
        </a>{" "}
        and we will help you.
      </p>
    </div>
  );
}

/**
 * Deposit by bank transfer, wire transfer or crypto, and withdraw by bank transfer or crypto.
 * Staff credit deposits once the money arrives and send withdrawals by hand.
 */
export default function ManualDeposit() {
  const [options, setOptions] = useState<Options | null>(null);
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");

  // the Deposit and Withdraw buttons link to #deposit and #withdraw: open that tab and scroll to it
  useEffect(() => {
    const open = () => {
      const hash = window.location.hash.slice(1);
      if (hash !== "deposit" && hash !== "withdraw") return;
      setTab(hash);
      requestAnimationFrame(() => document.getElementById("deposit")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [options]);

  // the wallet's deposit/withdraw panel is on screen: tell the live feed once
  useEffect(() => {
    if (options) track(tab === "withdraw" ? "withdrawStart" : "depositOpen");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(options)]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments/manual", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && d && setOptions(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!options) {
    return <section id="deposit" aria-label="Deposit and withdraw" className="skeleton mt-6 h-48 scroll-mt-24 rounded-xl" />;
  }
  const canDeposit = options.methods.length > 0;
  const canWithdraw = options.withdraw.methods.length > 0;
  const showing = tab;

  function pick(next: "deposit" | "withdraw") {
    if (next !== tab) track(next === "withdraw" ? "withdrawStart" : "depositOpen");
    setTab(next);
  }

  function done(data: Record<string, unknown>) {
    const next = data as unknown as Options & { account?: Parameters<typeof actions.applyAccount>[0] };
    setOptions({ limits: next.limits, methods: next.methods, withdraw: next.withdraw, requests: next.requests });
    if (next.account) actions.applyAccount(next.account);
  }

  return (
    <section id="deposit" aria-label="Deposit and withdraw" className="mt-6 scroll-mt-24 rounded-xl border border-line bg-surface p-4">
      <div className="mb-4">
        <Tabs label="Payment type" options={[{ id: "deposit", name: "Deposit" }, { id: "withdraw", name: "Withdraw" }]} value={tab} onPick={pick} />
      </div>
      {showing === "deposit" && (canDeposit ? <DepositForm options={options} onDone={done} /> : <Unavailable what="Deposits" />)}
      {showing === "withdraw" && (canWithdraw ? <WithdrawForm options={options} onDone={done} /> : <Unavailable what="Withdrawals" />)}

      {options.requests.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className={`mb-2 ${step}`}>Your recent requests</h3>
          <ul className="divide-y divide-line">
            {options.requests.map((r) => {
              const [text, tone] = STATUS[r.kind]?.[r.status] ?? [r.status, "text-muted"];
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium capitalize">
                      {r.kind} · <span className="normal-case">{r.method}</span>
                    </span>
                    <span className="block text-xs text-muted">{dateTime(r.createdAt)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="font-bold tabular-nums">{money(r.amount)}</span>
                    <span className={`block text-xs font-semibold ${tone}`}>{text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
