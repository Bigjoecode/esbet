"use client";

import Link from "next/link";
import { useState } from "react";
import AppSettings from "@/components/AppSettings";
import { useDemo } from "@/components/Demo";
import EmailSettings from "@/components/EmailSettings";
import Icon from "@/components/Icon";
import ManualDeposit from "@/components/ManualDeposit";
import ReferralCard from "@/components/ReferralCard";
import PaymentForms, { useDepositReturn } from "@/components/PaymentForms";
import { PROMO, dateTime, money } from "@/lib/format";
import { actions, useStore } from "@/lib/store";

const TOP_UPS = [10, 50, 100, 500];

export default function WalletPage() {
  const session = useStore((s) => s.session);
  const user = useStore((s) => s.user);
  const balance = useStore((s) => s.balance);
  const txns = useStore((s) => s.txns);
  const freebet = useStore((s) => s.freebet);
  const isAdmin = useStore((s) => s.isAdmin);
  const mode = useStore((s) => s.paymentsMode);
  const [busy, setBusy] = useState(0);
  const demo = useDemo();
  useDepositReturn(session === "user");

  async function topUp(amount: number) {
    setBusy(amount);
    await actions.deposit(amount);
    setBusy(0);
  }

  if (session === "loading") {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">Wallet</h1>
        <div className="skeleton h-40 rounded-xl" aria-hidden="true" />
      </div>
    );
  }

  if (session === "guest" || !user) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">Wallet</h1>
        <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center">
          <Icon name="wallet" size={36} className="mx-auto text-surface-3" />
          <p className="mt-3 text-sm font-medium">Log in to open your wallet</p>
          <p className="mt-1 text-sm text-muted">{demo ? "New accounts start with demo credits to play with." : "Deposit, withdraw and see your transactions."}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => actions.openAuth("login")}
              className="h-11 rounded-md border border-line px-5 text-sm font-semibold hover:border-muted"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => actions.openAuth("register")}
              className="h-11 rounded-md bg-volt px-5 text-sm font-bold text-bg hover:bg-volt-dim"
            >
              Join
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">Wallet</h1>

      <section aria-label="Balance" className="rounded-xl border border-line bg-gradient-to-br from-surface-2 to-surface p-5">
        <p className="text-sm text-muted">{demo ? "Demo balance" : "Balance"}</p>
        <p className="mt-1 font-display text-5xl font-bold tabular-nums text-volt">{money(balance)}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href="#deposit" className="flex h-12 items-center justify-center gap-1.5 rounded-md bg-volt text-base font-bold text-bg hover:bg-volt-dim">
            <Icon name="plus" size={18} /> Deposit
          </a>
          <a href="#withdraw" className="flex h-12 items-center justify-center rounded-md border border-line text-base font-semibold hover:border-muted">
            Withdraw
          </a>
        </div>
        {demo && mode === "off" && (
          <p className="mt-2 text-xs text-muted">Play money with no cash value. It cannot be withdrawn.</p>
        )}
        {freebet > 0 && (
          <p className="mt-3 border-t border-line pt-3 text-sm">
            Free bets: <span className="font-bold tabular-nums text-gold">{money(freebet)}</span>
            <span className="block text-xs text-muted">
              Tick &ldquo;Use free bet&rdquo; in the bet slip. Needs total odds of {PROMO.freebetMinOdds.toFixed(2)} or more; a win
              pays the winnings, not the stake. Free bets cannot be withdrawn.
            </span>
          </p>
        )}
      </section>

      <ManualDeposit />

      <PaymentForms />

      {demo && (
      <section aria-labelledby="topup" className="mt-6">
        <h2 id="topup" className="mb-2 text-sm font-semibold">
          Add demo credits
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TOP_UPS.map((amt) => (
            <button
              key={amt}
              type="button"
              disabled={busy !== 0}
              onClick={() => topUp(amt)}
              className="h-12 rounded-md border border-line bg-surface text-sm font-bold tabular-nums transition-colors hover:border-volt hover:text-volt disabled:opacity-50"
            >
              {busy === amt ? "Adding…" : `+${money(amt).replace(".00", "")}`}
            </button>
          ))}
        </div>
      </section>
      )}

      <ReferralCard />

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
                    {t.type}
                    {t.wallet === "freebet" ? " · free bet balance" : ""} · {dateTime(t.at)}
                  </p>
                </div>
                <p className={`shrink-0 text-sm font-bold tabular-nums ${t.wallet === "freebet" ? "text-gold" : t.amount >= 0 ? "text-up" : "text-ink"}`}>
                  {t.amount >= 0 ? "+" : "−"}
                  {money(Math.abs(t.amount))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="account" className="mt-8">
        <h2 id="account" className="mb-2 text-sm font-semibold">
          Account
        </h2>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="text-xs text-muted tabular-nums">{user.phone}</p>
          </div>
          <button
            type="button"
            onClick={() => actions.logout()}
            className="h-11 shrink-0 rounded-md border border-down/50 px-4 text-sm font-semibold text-down transition-colors hover:bg-down/10"
          >
            Log out
          </button>
        </div>
        {isAdmin && (
          <Link
            href="/admin"
            className="mt-2 flex h-12 items-center justify-between rounded-lg border border-gold/50 bg-surface px-4 text-sm font-semibold text-gold hover:bg-gold/10"
          >
            Open the back office
            <Icon name="chevron" size={18} />
          </Link>
        )}
        <EmailSettings />
        <AppSettings />
      </section>
    </div>
  );
}
