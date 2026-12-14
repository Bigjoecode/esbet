"use client";

import { useEffect, useState } from "react";
import { LIMITS, decodeBooking, encodeBooking, kickoff, money, oddsText, PROMO } from "@/lib/format";
import { fetchSelections } from "@/lib/hooks";
import { actions, getState, slipTotals, useStore } from "@/lib/store";
import type { SlipSelection } from "@/lib/types";
import { track } from "@/lib/track";
import Icon from "./Icon";
import TeamBadge from "./TeamBadge";

const QUICK_STAKES = [5, 10, 50, 100];

function BookingLoader() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(e: React.FormEvent) {
    e.preventDefault();
    const keys = decodeBooking(code);
    if (keys.length === 0) {
      setError("That code is not valid. Check it and try again.");
      return;
    }
    setBusy(true);
    const states = await fetchSelections(keys);
    setBusy(false);
    if (!states) {
      setError("Could not load the code. Check your connection and try again.");
      return;
    }
    const slip: SlipSelection[] = [];
    for (const key of keys) {
      const st = states[key];
      if (!st || st.eventStatus === "finished") continue;
      const [eventId, marketId, selectionId] = key.split("|");
      if (slip.some((s) => s.eventId === eventId)) continue;
      slip.push({ key, eventId, marketId, selectionId, ...st.info, odds: st.odds, live: st.eventStatus === "live" });
    }
    if (slip.length === 0) {
      setError("All matches in this code have already finished.");
      return;
    }
    setError("");
    setCode("");
    actions.loadSlip(slip);
    actions.toast(`Loaded ${slip.length} selection${slip.length === 1 ? "" : "s"}`, "success");
  }

  return (
    <form onSubmit={load} className="space-y-2">
      <label htmlFor="booking-code" className="block text-sm font-medium">
        Have a booking code?
      </label>
      <div className="flex gap-2">
        <input
          id="booking-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Paste code"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-base placeholder:text-muted/60"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          className="h-11 rounded-md bg-surface-3 px-4 text-sm font-semibold transition-colors hover:bg-line disabled:opacity-40"
        >
          {busy ? "Loading…" : "Load"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-down">
          {error}
        </p>
      )}
    </form>
  );
}

export default function BetSlip({ onClose }: { onClose?: () => void }) {
  const slip = useStore((s) => s.slip);
  const stake = useStore((s) => s.stake);
  const balance = useStore((s) => s.balance);
  const freebet = useStore((s) => s.freebet);
  const [wantFree, setWantFree] = useState(false);
  const session = useStore((s) => s.session);
  const guest = session !== "user";
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState("");
  const [placed, setPlaced] = useState<{ id: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // keep slip prices current while it has selections
  const keys = slip.map((s) => s.key).join(";");
  useEffect(() => {
    if (!keys) return;
    let cancelled = false;
    const sync = async () => {
      const states = await fetchSelections(keys.split(";"));
      if (!cancelled && states && actions.syncSlip(states)) setNotice("Some odds changed. Review before placing.");
    };
    const timer = setInterval(sync, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [keys]);

  const { totalOdds, bonus, potentialWin: fullPayout, blocked } = slipTotals(slip, stake);
  // staking from the free bet balance: needs minimum odds, and a win pays the winnings without the stake
  const free = !guest && wantFree && freebet > 0;
  const potentialWin = free ? Math.max(0, fullPayout - stake) : fullPayout;
  const stakeError =
    stake < LIMITS.minStake
      ? `Minimum stake is ${money(LIMITS.minStake)}`
      : free && stake > freebet
        ? "Stake is more than your free bet balance."
        : free && totalOdds < PROMO.freebetMinOdds
          ? `A free bet needs total odds of ${PROMO.freebetMinOdds.toFixed(2)} or more. Add selections or pick higher odds.`
          : !guest && !free && stake > balance
            ? "Stake is more than your balance. Add funds in Wallet."
            : "";

  async function place() {
    if (guest) {
      actions.openAuth("login");
      return;
    }
    setPlacing(true);
    setNotice("");
    track("betPlacing");
    try {
      const current = getState().slip;
      const res = await fetch("/api/bets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stake, freebet: free, selections: current.map((s) => ({ key: s.key, odds: s.odds })) }),
      });
      const body = await res.json();
      if (res.status === 401) {
        actions.applyAccount(null);
        actions.openAuth("login");
      } else if (res.status === 409) {
        const states = await fetchSelections(current.map((s) => s.key));
        if (states) actions.syncSlip(states);
        setNotice("Odds changed while placing. Review your slip and place again.");
      } else if (!res.ok) {
        setNotice(body.error ?? "The bet could not be placed. Try again.");
      } else {
        const code = encodeBooking(current.map((s) => s.key));
        actions.applyAccount(body.account);
        actions.clearSlip();
        setPlaced({ id: body.betId, code });
        setCopied(false);
        actions.toast("Bet placed. Good luck!", "success");
      }
    } catch {
      setNotice("Connection problem. Your bet was not placed. Try again.");
    }
    setPlacing(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wide">
          Bet Slip
          <span className="rounded-full bg-volt px-2 py-0.5 font-sans text-xs font-bold text-bg tabular-nums">
            {slip.length}
          </span>
        </h2>
        <div className="flex items-center gap-1">
          {slip.length > 0 && (
            <button
              type="button"
              onClick={() => actions.clearSlip()}
              className="flex h-11 items-center gap-1.5 rounded-md px-2 text-sm text-muted hover:text-ink"
            >
              <Icon name="trash" size={16} /> Clear
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bet slip"
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:text-ink"
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      </div>

      {slip.length === 0 ? (
        <div className="space-y-5 overflow-y-auto p-4">
          {placed && (
            <div className="animate-fade rounded-lg border border-up/40 bg-up/10 p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold text-up">
                <Icon name="check" size={18} /> Bet {placed.id} placed
              </p>
              <p className="mt-2 text-muted">Share these picks with a booking code:</p>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(placed.code).catch(() => {});
                  setCopied(true);
                }}
                className="mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-md bg-bg px-3 py-2 text-left"
              >
                <span className="truncate font-mono text-xs">{placed.code}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-volt">
                  <Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "Copied" : "Copy"}
                </span>
              </button>
            </div>
          )}
          <div className="py-4 text-center">
            <Icon name="slip" size={36} className="mx-auto text-surface-3" />
            <p className="mt-3 text-sm font-medium">Your bet slip is empty</p>
            <p className="mt-1 text-sm text-muted">Tap any odds to add a selection.</p>
          </div>
          <BookingLoader />
        </div>
      ) : (
        <>
          <ul className="thin-scrollbar min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {slip.map((s) => (
              <li key={s.key} className="flex gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.selectionLabel}</p>
                  <p className="truncate text-xs text-muted">{s.marketName}</p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                    <TeamBadge team={s.home} size={14} />
                    <span className="truncate">
                      {s.home} v {s.away}
                    </span>
                    <TeamBadge team={s.away} size={14} />
                  </p>
                  <p className="text-xs text-muted">
                    {s.live ? <span className="font-semibold text-live">Live</span> : kickoff(s.startTime)}
                  </p>
                </div>
                <div className="flex flex-col items-end justify-between">
                  <button
                    type="button"
                    onClick={() => actions.remove(s.key)}
                    aria-label={`Remove ${s.selectionLabel}`}
                    className="-mr-2 -mt-2 flex h-9 w-9 items-center justify-center rounded-md text-muted hover:text-ink"
                  >
                    <Icon name="close" size={16} />
                  </button>
                  {s.odds === null ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-down">
                      <Icon name="lock" size={12} /> Suspended
                    </span>
                  ) : (
                    <span className="font-display text-lg font-bold tabular-nums text-volt">{oddsText(s.odds)}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-3 border-t border-line bg-surface-2/50 p-4">
            <div>
              <label htmlFor="stake" className="mb-1.5 block text-sm font-medium">
                Stake ($)
              </label>
              <input
                id="stake"
                type="text"
                inputMode="numeric"
                value={stake === 0 ? "" : String(stake)}
                onChange={(e) => actions.setStake(Number(e.target.value.replace(/\D/g, "")))}
                aria-describedby="stake-help"
                aria-invalid={Boolean(stakeError)}
                className="h-12 w-full rounded-md border border-line bg-bg px-3 text-base font-semibold tabular-nums"
              />
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {QUICK_STAKES.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => actions.setStake(stake + amt)}
                    className="h-9 rounded-md bg-surface-3 text-xs font-semibold tabular-nums transition-colors hover:bg-line"
                  >
                    +{amt.toLocaleString("en-US")}
                  </button>
                ))}
              </div>
              <p id="stake-help" className={`mt-1.5 text-xs ${stakeError ? "text-down" : "text-muted"}`}>
                {stakeError || (guest ? "Log in to place this bet." : free ? `Free bet balance ${money(freebet)}` : `Balance ${money(balance)}`)}
              </p>
              {!guest && freebet > 0 && (
                <label className="mt-2 flex min-h-11 items-center gap-3 rounded-md border border-gold/40 bg-gold/5 px-3 text-sm">
                  <input
                    type="checkbox"
                    checked={wantFree}
                    onChange={(e) => setWantFree(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-[#c8f53c]"
                  />
                  <span>
                    Use free bet <span className="font-semibold tabular-nums text-gold">({money(freebet)})</span>
                    {free && <span className="block text-xs text-muted">A win pays the winnings, not the stake.</span>}
                  </span>
                </label>
              )}
            </div>

            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{slip.length > 1 ? `Multiple (${slip.length})` : "Single"} odds</dt>
                <dd className="font-semibold tabular-nums">{oddsText(totalOdds)}</dd>
              </div>
              {!free && slip.length >= PROMO.insuranceMinSelections && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">One-cut insurance</dt>
                  <dd className="text-right text-xs font-semibold text-gold">
                    Lose by one, stake back as a free bet (up to {money(PROMO.insuranceMax).replace(".00", "")})
                  </dd>
                </div>
              )}
              {bonus > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Accumulator bonus</dt>
                  <dd className="font-semibold text-gold">+{bonus}%</dd>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base">
                <dt className="font-medium">Potential win</dt>
                <dd className="font-display text-xl font-bold tabular-nums text-volt">{money(potentialWin)}</dd>
              </div>
            </dl>

            {(notice || blocked) && (
              <p role="alert" className="rounded-md bg-gold/10 px-3 py-2 text-xs text-gold">
                {blocked ? "Remove suspended selections to place this bet." : notice}
              </p>
            )}

            <button
              type="button"
              onClick={place}
              disabled={placing || blocked || Boolean(stakeError)}
              className="h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:cursor-not-allowed disabled:opacity-40"
            >
              {placing ? "Placing…" : guest ? "Log in to place bet" : `Place ${free ? "free bet" : "bet"} ${money(stake)}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
