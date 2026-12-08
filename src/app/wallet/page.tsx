"use client";

import { dateTime, naira } from "@/lib/format";
import { actions, useStore } from "@/lib/store";

const TOP_UPS = [1000, 5000, 10000, 50000];

export default function WalletPage() {
  const balance = useStore((s) => s.balance);
  const txns = useStore((s) => s.txns);
  const hydrated = useStore((s) => s.hydrated);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">Wallet</h1>

      <section aria-label="Balance" className="rounded-xl border border-line bg-gradient-to-br from-surface-2 to-surface p-5">
        <p className="text-sm text-muted">Demo balance</p>
        <p className="mt-1 font-display text-5xl font-bold tabular-nums text-volt">
          {hydrated ? naira(balance) : "₦—"}
        </p>
        <p className="mt-2 text-xs text-muted">Play money with no cash value. It cannot be withdrawn.</p>
      </section>

      <section aria-labelledby="topup" className="mt-6">
        <h2 id="topup" className="mb-2 text-sm font-semibold">
          Add demo credits
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TOP_UPS.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => actions.deposit(amt)}
              className="h-12 rounded-md border border-line bg-surface text-sm font-bold tabular-nums transition-colors hover:border-volt hover:text-volt"
            >
              +{naira(amt).replace(".00", "")}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="history" className="mt-8">
        <h2 id="history" className="mb-2 text-sm font-semibold">
          Transactions
        </h2>
        {txns.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">
            No transactions yet.
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {txns.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{t.note}</p>
                  <p className="text-xs capitalize text-muted">
                    {t.type} · {dateTime(t.at)}
                  </p>
                </div>
                <p className={`shrink-0 text-sm font-bold tabular-nums ${t.amount >= 0 ? "text-up" : "text-ink"}`}>
                  {t.amount >= 0 ? "+" : "−"}
                  {naira(Math.abs(t.amount))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
