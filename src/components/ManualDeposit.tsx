"use client";

import { useEffect, useState } from "react";
import { dateTime, money } from "@/lib/format";
import { actions } from "@/lib/store";

interface Method {
  id: "bank" | "wire" | "crypto";
  name: string;
  instructions: string;
}
interface DepositRequest {
  id: string;
  method: string;
  amount: number;
  status: string;
  createdAt: number;
}
interface Options {
  limits: { min: number; max: number };
  methods: Method[];
  requests: DepositRequest[];
}

const field =
  "h-12 w-full rounded-md border border-line bg-bg px-3 text-base placeholder:text-muted/60 aria-[invalid=true]:border-down";
const STATUS: Record<string, [string, string]> = {
  pending: ["Being checked", "text-gold"],
  successful: ["Credited", "text-up"],
  failed: ["Not approved", "text-down"],
};

/** Deposit by bank transfer, wire transfer or crypto. Credited by staff once the money arrives. */
export default function ManualDeposit() {
  const [options, setOptions] = useState<Options | null>(null);
  const [methodId, setMethodId] = useState("");
  const [amount, setAmount] = useState("50");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);
  const [copied, setCopied] = useState(false);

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

  if (!options || (options.methods.length === 0 && options.requests.length === 0)) return null;
  const method = options.methods.find((m) => m.id === methodId) ?? options.methods[0];

  async function copy() {
    if (!method) return;
    try {
      await navigator.clipboard.writeText(method.instructions);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!method) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/payments/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: method.id, amount: Number(amount), reference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({ error: data.error ?? "Could not send your request. Try again.", field: data.field });
      } else {
        setOptions({ limits: data.limits, methods: data.methods, requests: data.requests });
        setReference("");
        actions.toast("Request received. We will credit your balance once the payment arrives.", "success");
      }
    } catch {
      setError({ error: "Connection problem. Check your network and try again." });
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="manual-deposit" className="mt-6 rounded-xl border border-line bg-surface p-4">
      <h2 id="manual-deposit" className="mb-3 text-sm font-semibold">
        Deposit
      </h2>
      {method && (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div role="tablist" aria-label="Payment method" className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-surface-2 p-1">
            {options.methods.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={m.id === method.id}
                onClick={() => {
                  setMethodId(m.id);
                  setError(null);
                }}
                className={`h-10 rounded-md px-1 text-sm font-semibold transition-colors ${
                  m.id === method.id ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"
                }`}
              >
                {m.name}
              </button>
            ))}
          </div>

          <div className="rounded-md border border-line bg-bg p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">1. Send your payment to</p>
              <button type="button" onClick={copy} className="h-8 shrink-0 rounded-md border border-line px-2.5 text-xs font-semibold hover:border-muted">
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm">{method.instructions}</p>
          </div>

          <p className="text-xs font-semibold uppercase tracking-wide text-muted">2. Tell us what you sent</p>
          <div>
            <label htmlFor="manual-amount" className="mb-1.5 block text-sm font-medium">
              Amount sent ($)
            </label>
            <input
              id="manual-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
              aria-invalid={error?.field === "amount" || undefined}
              className={`${field} font-semibold tabular-nums`}
            />
            <p className="mt-1.5 text-xs text-muted">
              Between {money(options.limits.min)} and {money(options.limits.max)}.
            </p>
          </div>
          <div>
            <label htmlFor="manual-reference" className="mb-1.5 block text-sm font-medium">
              {method.id === "crypto" ? "Transaction hash (TxID)" : "Sender name or transfer reference"}
            </label>
            <input
              id="manual-reference"
              autoComplete="off"
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-invalid={error?.field === "reference" || undefined}
              className={field}
            />
            <p className="mt-1.5 text-xs text-muted">We use this to match your payment to your account.</p>
          </div>
          {error && (
            <p role="alert" className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">
              {error.error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !amount || reference.trim().length < 3}
            className="h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Sending…" : `I have sent ${money(Number(amount) || 0)}`}
          </button>
          <p className="text-xs text-muted">
            Your balance is credited after we confirm the payment has arrived. Only submit once you have paid.
          </p>
        </form>
      )}

      {options.requests.length > 0 && (
        <div className={method ? "mt-5 border-t border-line pt-4" : ""}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Your recent deposit requests</h3>
          <ul className="divide-y divide-line">
            {options.requests.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{r.method}</span>
                  <span className="block text-xs text-muted">{dateTime(r.createdAt)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="font-bold tabular-nums">{money(r.amount)}</span>
                  <span className={`block text-xs font-semibold ${STATUS[r.status]?.[1] ?? "text-muted"}`}>
                    {STATUS[r.status]?.[0] ?? r.status}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
