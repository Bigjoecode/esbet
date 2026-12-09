"use client";

import Link from "next/link";
import { useState } from "react";
import { usePoll } from "@/lib/hooks";
import Icon from "@/components/Icon";
import { fightResult, isFightId } from "@/lib/fights";
import { dateTime, money, oddsText } from "@/lib/format";
import { actions, post, useStore } from "@/lib/store";
import type { Bet, SelectionResult } from "@/lib/types";

const STATUS: Record<Bet["status"], { label: string; cls: string }> = {
  open: { label: "Open", cls: "bg-gold/15 text-gold" },
  won: { label: "Won", cls: "bg-up/15 text-up" },
  lost: { label: "Lost", cls: "bg-down/15 text-down" },
  void: { label: "Void", cls: "bg-surface-3 text-muted" },
  cashout: { label: "Cashed out", cls: "bg-up/15 text-up" },
};

const RESULT: Record<SelectionResult, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "text-gold" },
  won: { label: "Won", cls: "text-up" },
  lost: { label: "Lost", cls: "text-down" },
  void: { label: "Void", cls: "text-muted" },
};

/** Cash out an open bet: the offer, then a second tap to confirm the amount. */
function Cashout({ bet, quote }: { bet: Bet; quote: number }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      const { ok, data } = await post("/api/bets/cashout", { betId: bet.id, amount: quote });
      if (ok) {
        actions.applyAccount(data.account);
        actions.toast(`Cashed out ${money(data.amount)}. It is in your wallet.`, "success");
      } else {
        actions.toast(
          data.amount ? `The cashout value changed to ${money(data.amount)}. Check it and try again.` : (data.error ?? "Cashout failed. Try again."),
          "error",
        );
        setConfirming(false);
      }
    } catch {
      actions.toast("Connection problem. The bet was not cashed out.", "error");
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
      {confirming ? (
        <>
          <p className="text-sm">
            Take <span className="font-bold tabular-nums text-volt">{money(quote)}</span> now and close this bet?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="h-10 rounded-md border border-line px-4 text-sm font-semibold hover:border-muted disabled:opacity-50"
            >
              Keep bet
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={confirm}
              className="h-10 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50"
            >
              {busy ? "Cashing out…" : "Confirm"}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-muted">Settle this bet now instead of waiting for the result.</p>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="h-10 rounded-md border border-volt px-4 text-sm font-bold tabular-nums text-volt hover:bg-volt/10"
          >
            Cash out {money(quote)}
          </button>
        </>
      )}
    </div>
  );
}

function BetCard({ bet, quote }: { bet: Bet; quote?: number }) {
  const status = STATUS[bet.status];
  return (
    <li className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 bg-surface-2/60 px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {bet.selections.length > 1 ? `Multiple (${bet.selections.length})` : "Single"}
            {bet.freebet && <span className="ml-2 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-bold text-gold">Free bet</span>}
          </p>
          <p className="truncate text-xs text-muted">
            {bet.id} · {dateTime(bet.placedAt)}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${status.cls}`}>{status.label}</span>
      </div>
      <ul className="divide-y divide-line">
        {bet.selections.map((s) => {
          const result = RESULT[s.result ?? "pending"];
          return (
            <li key={s.key} className="flex items-start justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{s.selectionLabel}</p>
                <p className="truncate text-xs text-muted">
                  {s.marketName} ·{" "}
                  <Link href={`/event/${s.eventId}`} className="hover:text-ink hover:underline">
                    {s.home} v {s.away}
                  </Link>
                  {s.finalScore
                    ? isFightId(s.eventId)
                      ? ` · ${fightResult(s.finalScore, s.home, s.away)}`
                      : ` · FT ${s.finalScore[0]}:${s.finalScore[1]}`
                    : ""}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold tabular-nums">{oddsText(s.odds)}</p>
                <p className={`text-xs font-semibold ${result.cls}`}>{result.label}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <dl className="grid grid-cols-3 gap-2 border-t border-line px-4 py-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Stake</dt>
          <dd className="font-semibold tabular-nums">{money(bet.stake)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Odds{bet.bonusPct ? ` · +${bet.bonusPct}%` : ""}</dt>
          <dd className="font-semibold tabular-nums">{oddsText(bet.totalOdds)}</dd>
        </div>
        <div className="text-right">
          <dt className="text-xs text-muted">{bet.status === "open" ? "Potential win" : "Payout"}</dt>
          <dd className={`font-bold tabular-nums ${bet.status === "won" || bet.status === "cashout" ? "text-up" : bet.status === "open" ? "text-volt" : ""}`}>
            {money(bet.status === "open" ? bet.potentialWin : bet.payout)}
          </dd>
        </div>
      </dl>
      {bet.status === "open" && quote !== undefined && <Cashout bet={bet} quote={quote} />}
    </li>
  );
}

export default function BetsPage() {
  const bets = useStore((s) => s.bets);
  const session = useStore((s) => s.session);
  const [tab, setTab] = useState<"open" | "settled">("open");
  const open = bets.filter((b) => b.status === "open");
  const shown = tab === "open" ? open : bets.filter((b) => b.status !== "open");
  // cashout offers move with the odds, so they are refreshed while open bets are on screen
  const offers = usePoll<{ quotes: Record<string, number> }>(
    session === "user" && tab === "open" && open.length > 0 ? "/api/bets/cashout" : null,
    10_000,
  ).data?.quotes;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 font-display text-3xl font-bold uppercase tracking-wide">My Bets</h1>
      <div role="tablist" aria-label="Bet status" className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1">
        {(["open", "settled"] as const).map((t) => (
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
            {t === "open" && open.length > 0 ? ` (${open.length})` : ""}
          </button>
        ))}
      </div>

      {session === "loading" ? (
        <div className="skeleton h-40 rounded-lg" aria-hidden="true" />
      ) : session === "guest" ? (
        <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center">
          <Icon name="bets" size={36} className="mx-auto text-surface-3" />
          <p className="mt-3 text-sm font-medium">Log in to see your bets</p>
          <p className="mt-1 text-sm text-muted">Your bets are saved to your account, on any device.</p>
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
      ) : shown.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center">
          <Icon name="bets" size={36} className="mx-auto text-surface-3" />
          <p className="mt-3 text-sm font-medium">
            {tab === "open" ? "You have no open bets" : "No settled bets yet"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {tab === "open"
              ? "Pick some odds and place a bet to see it here."
              : "Bets move here once every match on them has finished."}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex h-11 items-center rounded-md bg-volt px-5 text-sm font-bold text-bg hover:bg-volt-dim"
          >
            Browse matches
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((bet) => (
            <BetCard key={bet.id} bet={bet} quote={offers?.[bet.id]} />
          ))}
        </ul>
      )}
    </div>
  );
}
