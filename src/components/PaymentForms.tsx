"use client";

import { useEffect, useState } from "react";
import { naira } from "@/lib/format";
import { actions, useStore } from "@/lib/store";

const QUICK = [1000, 2000, 5000, 10000];
const field =
  "h-12 w-full rounded-md border border-line bg-bg px-3 text-base placeholder:text-muted/60 aria-[invalid=true]:border-down";
const primary =
  "h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:cursor-not-allowed disabled:opacity-40";

interface FormError {
  error: string;
  field?: string;
}

async function post(url: string, body: unknown) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: "Connection problem. Check your network and try again." } };
  }
}

function AmountField({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        Amount (₦)
      </label>
      <input
        id={id}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 7))}
        aria-invalid={invalid || undefined}
        className={`${field} font-semibold tabular-nums`}
      />
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {QUICK.map((amt) => (
          <button
            key={amt}
            type="button"
            onClick={() => onChange(String(amt))}
            className="h-9 rounded-md bg-surface-3 text-xs font-semibold tabular-nums transition-colors hover:bg-line"
          >
            {amt.toLocaleString("en-NG")}
          </button>
        ))}
      </div>
    </div>
  );
}

function ErrorNote({ error }: { error: FormError | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">
      {error.error}
    </p>
  );
}

function DepositForm() {
  const savedEmail = useStore((s) => s.user)?.email ?? "";
  const [amount, setAmount] = useState("1000");
  const [email, setEmail] = useState(savedEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/payments/deposit", { amount: Number(amount), email });
    if (ok && data.link) {
      // hand over to Flutterwave's hosted checkout; card details never touch this site
      window.location.assign(data.link);
      return;
    }
    setBusy(false);
    setError({ error: data.error ?? "Could not start the payment. Try again.", field: data.field });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <AmountField id="deposit-amount" value={amount} onChange={setAmount} invalid={error?.field === "amount"} />
      <div>
        <label htmlFor="deposit-email" className="mb-1.5 block text-sm font-medium">
          Email for your receipt
        </label>
        <input
          id="deposit-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error?.field === "email" || undefined}
          className={field}
        />
      </div>
      <ErrorNote error={error} />
      <button type="submit" disabled={busy || !amount} className={primary}>
        {busy ? "Opening Flutterwave…" : `Deposit ${naira(Number(amount) || 0)}`}
      </button>
      <p className="text-xs text-muted">
        You will pay on Flutterwave&apos;s secure page by card, bank transfer or USSD, then return here.
      </p>
    </form>
  );
}

function WithdrawForm() {
  const balance = useStore((s) => s.balance);
  const [banks, setBanks] = useState<{ code: string; name: string }[] | null>(null);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [lookup, setLookup] = useState<{ key: string; name: string | null; error: string | null } | null>(null);
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments/banks")
      .then((r) => r.json())
      .then((d) => !cancelled && setBanks(Array.isArray(d.banks) ? d.banks : []))
      .catch(() => !cancelled && setBanks([]));
    return () => {
      cancelled = true;
    };
  }, []);

  // look the account name up as soon as there is a bank and a full account number
  const key = bankCode && accountNumber.length === 10 ? `${bankCode}:${accountNumber}` : "";
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { ok, data } = await post("/api/payments/resolve", { bankCode, accountNumber });
      if (cancelled) return;
      setLookup({ key, name: ok ? data.accountName : null, error: ok ? null : (data.error ?? "Could not check this account.") });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, bankCode, accountNumber]);

  const current = lookup?.key === key ? lookup : null;
  const checking = Boolean(key) && !current;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/payments/withdraw", { amount: Number(amount), bankCode, accountNumber });
    setBusy(false);
    if (data.account) actions.applyAccount(data.account);
    if (!ok) {
      setError({ error: data.error ?? "The withdrawal could not be started. Try again.", field: data.field });
      void actions.refresh();
      return;
    }
    actions.toast("Withdrawal requested. It usually arrives within minutes.", "success");
    setAccountNumber("");
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="withdraw-bank" className="mb-1.5 block text-sm font-medium">
          Bank
        </label>
        <select
          id="withdraw-bank"
          value={bankCode}
          onChange={(e) => setBankCode(e.target.value)}
          disabled={!banks}
          aria-invalid={error?.field === "bankCode" || undefined}
          className={field}
        >
          <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
          {banks?.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
        {banks?.length === 0 && (
          <p role="alert" className="mt-1.5 text-sm text-down">
            Could not load banks. Reload the page to try again.
          </p>
        )}
      </div>
      <div>
        <label htmlFor="withdraw-account" className="mb-1.5 block text-sm font-medium">
          Account number
        </label>
        <input
          id="withdraw-account"
          inputMode="numeric"
          autoComplete="off"
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
          aria-invalid={Boolean(current?.error) || error?.field === "accountNumber" || undefined}
          aria-describedby="withdraw-account-status"
          className={`${field} tabular-nums`}
        />
        <p id="withdraw-account-status" aria-live="polite" className="mt-1.5 min-h-5 text-sm">
          {checking && <span className="text-muted">Checking account…</span>}
          {current?.name && <span className="font-semibold text-up">{current.name}</span>}
          {current?.error && <span className="text-down">{current.error}</span>}
          {!key && <span className="text-muted">10 digits. The account must be in your name.</span>}
        </p>
      </div>
      <AmountField id="withdraw-amount" value={amount} onChange={setAmount} invalid={error?.field === "amount"} />
      <p className="text-xs text-muted">Available: {naira(balance)}. Minimum withdrawal ₦1,000.</p>
      <ErrorNote error={error} />
      <button type="submit" disabled={busy || !current?.name || !amount} className={primary}>
        {busy ? "Sending…" : `Withdraw ${naira(Number(amount) || 0)}`}
      </button>
    </form>
  );
}

/** Deposit and withdrawal forms, shown when Flutterwave payments are configured. */
export default function PaymentForms() {
  const mode = useStore((s) => s.paymentsMode);
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  if (mode === "off") return null;

  return (
    <section aria-label="Deposit and withdraw" className="mt-6 rounded-xl border border-line bg-surface p-4">
      {mode === "test" && (
        <p className="mb-4 rounded-md bg-gold/10 px-3 py-2 text-xs text-gold">
          Test payments: Flutterwave is in sandbox mode. Use Flutterwave test cards. No real money moves.
        </p>
      )}
      <div role="tablist" aria-label="Payment type" className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1">
        {(["deposit", "withdraw"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 rounded-md text-sm font-semibold capitalize transition-colors ${
              tab === t ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "deposit" ? <DepositForm /> : <WithdrawForm />}
    </section>
  );
}

/**
 * Flutterwave sends the customer back to /wallet with the result in the query string.
 * Confirm it with the server once, then clean the URL.
 */
export function useDepositReturn(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const txRef = params.get("tx_ref");
    if (!txRef) return;
    const status = params.get("status");
    const transactionId = params.get("transaction_id");
    window.history.replaceState(null, "", window.location.pathname);

    void (async () => {
      const cancelled = status === "cancelled" || !transactionId;
      const { ok, data } = await post("/api/payments/verify", { txRef, transactionId, cancelled });
      if (data.account) actions.applyAccount(data.account);
      if (ok && data.result === "credited") actions.toast("Deposit received. Your balance is updated.", "success");
      else if (ok && data.result === "pending") actions.toast("Payment is still processing. It will be credited once confirmed.", "info");
      else if (cancelled) actions.toast("Payment cancelled. You were not charged.", "info");
      else actions.toast(data.error ?? "The payment did not go through.", "error");
    })();
  }, [ready]);
}
