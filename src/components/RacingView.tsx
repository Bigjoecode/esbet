"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import { usePoll } from "@/lib/hooks";
import { actions, post, useStore } from "@/lib/store";

interface RunnerCard {
  i: number;
  name: string;
  odds: number;
}
interface RaceCard {
  race: number;
  offAt: number;
  finishAt: number;
  runners: RunnerCard[];
}
interface Reveal extends RaceCard {
  order: number[];
  top3: string[];
}
interface MyBet {
  id: string;
  race: number;
  runnerName: string;
  stake: number;
  odds: number;
  status: string;
}
interface State {
  enabled: boolean;
  minBet: number;
  maxBet: number;
  now: number;
  next: RaceCard[];
  running: Reveal | null;
  results: Reveal[];
  myBets: MyBet[];
}

const card = "rounded-xl border border-line bg-surface p-4";
const btn = "h-11 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";

/** The current time, refreshed twice a second. Null until the page is live in the browser,
 *  so the production prerender never reads the clock. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, []);
  return now;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function RacingView() {
  const session = useStore((s) => s.session);
  const balance = useStore((s) => s.balance);
  const [reloadN, setReloadN] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  const lastResult = useRef<number>(-1);
  const load = () => setReloadN((n) => n + 1);

  const { data: body } = usePoll<{ data: State }>(`/api/racing/state?n=${reloadN}`, 3000);
  const state = body?.data ?? null;

  // when a new race result comes in, pull the fresh balance (payouts land server-side)
  useEffect(() => {
    const latest = state?.results[0]?.race ?? -1;
    if (latest > lastResult.current) {
      if (lastResult.current !== -1 && session === "user") actions.refresh();
      lastResult.current = latest;
    }
  }, [state, session]);

  if (!state || now === null) return <div className="mx-auto max-w-3xl px-3 py-6"><div className="skeleton h-80 rounded-xl" /></div>;

  const featured = state.next[0];
  const bettingOpen = featured && now < featured.offAt;

  return (
    <div className="mx-auto max-w-3xl px-3 py-5 pb-24">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Virtual Racing</h1>
          <p className="text-xs text-muted">A new race every 2½ minutes, around the clock.</p>
        </div>
        {session === "user" && <span className="text-sm text-muted">Balance <b className="text-ink">{money(balance)}</b></span>}
      </div>

      {!state.enabled && <p className={`${card} mb-4 text-sm text-down`}>Racing is closed right now. Please check back later.</p>}

      {state.running && <RaceTrack reveal={state.running} now={now} />}

      {featured && (
        <section className={`${card} mb-4`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Race {featured.race} · next off</h2>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${bettingOpen ? "bg-surface-2 text-volt" : "bg-surface-2 text-muted"}`}>
              {bettingOpen ? `Off in ${mmss(featured.offAt - now)}` : "Betting closed"}
            </span>
          </div>
          <BetCard race={featured} open={Boolean(bettingOpen) && state.enabled} session={session} min={state.minBet} max={state.maxBet} balance={balance} onDone={load} onError={setError} />
          {error && <p className="mt-2 text-sm text-down">{error}</p>}
        </section>
      )}

      {state.myBets.length > 0 && (
        <section className={`${card} mb-4`}>
          <h2 className="mb-2 text-sm font-semibold">Your racing bets</h2>
          <ul className="divide-y divide-line text-sm">
            {state.myBets.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2">
                <span className="min-w-0 truncate">R{b.race} · {b.runnerName} <span className="text-muted">@ {b.odds.toFixed(2)}</span></span>
                <span className={`ml-2 shrink-0 font-semibold ${b.status === "won" ? "text-up" : b.status === "lost" ? "text-muted" : "text-volt"}`}>
                  {b.status === "won" ? `Won ${money(b.stake * b.odds)}` : b.status === "lost" ? "Lost" : `${money(b.stake)} open`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {state.results.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-sm font-semibold">Recent results</h2>
          <ul className="space-y-1 text-sm">
            {state.results.map((r) => (
              <li key={r.race} className="flex items-center gap-2">
                <span className="text-muted">R{r.race}</span>
                <span className="font-semibold text-volt">🏆 {r.top3[0]}</span>
                <span className="truncate text-xs text-muted">then {r.top3.slice(1).join(", ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function BetCard({ race, open, session, min, max, balance, onDone, onError }: { race: RaceCard; open: boolean; session: string; min: number; max: number; balance: number; onDone: () => void; onError: (s: string | null) => void }) {
  const [runner, setRunner] = useState<number | null>(null);
  const [stake, setStake] = useState(String(min));
  const [busy, setBusy] = useState(false);
  const value = Math.max(0, Number(stake) || 0);
  const pick = race.runners.find((r) => r.i === runner);

  async function place() {
    if (session !== "user") return actions.openAuth("login");
    if (runner === null) return onError("Pick a runner first.");
    setBusy(true);
    onError(null);
    const { ok, data } = await post("/api/racing/bet", { race: race.race, runner, stake: value });
    if (!ok) onError(data.error ?? "Could not place the bet.");
    else {
      actions.toast(`Bet placed: ${pick?.name} to win Race ${race.race}.`, "success");
      setRunner(null);
      actions.refresh();
      onDone();
    }
    setBusy(false);
  }

  return (
    <>
      <ul className="mb-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {race.runners.map((r) => (
          <li key={r.i}>
            <button
              type="button"
              disabled={!open}
              onClick={() => setRunner(r.i)}
              className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors disabled:opacity-60 ${runner === r.i ? "border-volt bg-volt/10" : "border-line hover:border-muted"}`}
            >
              <span className="flex items-center gap-2"><span className="inline-flex h-5 w-5 items-center justify-center rounded bg-surface-2 text-xs font-bold text-muted">{r.i + 1}</span>{r.name}</span>
              <span className="font-bold tabular-nums text-volt">{r.odds.toFixed(2)}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-medium text-muted">Stake
            <input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className="mt-1 block h-11 w-28 rounded-md border border-line bg-bg px-3 text-sm text-ink" />
          </label>
          <span className="text-xs text-muted">To win <b className="text-ink">{pick ? money(Math.floor(value * pick.odds * 100) / 100) : "—"}</b></span>
          <button onClick={place} disabled={busy || runner === null || value < min || value > max || value > balance} className={`${btn} ml-auto`}>
            {busy ? "Placing…" : session === "user" ? "Place bet" : "Log in to bet"}
          </button>
        </div>
      )}
    </>
  );
}

/** A simple animated track: lanes run to their finishing positions over the race time. */
function RaceTrack({ reveal, now }: { reveal: Reveal; now: number }) {
  const total = reveal.finishAt - reveal.offAt;
  const progress = Math.min(1, Math.max(0, (now - reveal.offAt) / total));
  const finished = now >= reveal.finishAt;
  // each runner's screen position: leaders pull ahead as the race runs
  const place = new Map(reveal.order.map((runnerIndex, pos) => [runnerIndex, pos]));
  const n = reveal.runners.length;
  return (
    <section className={`${card} mb-4`}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Race {reveal.race} {finished ? "· result" : "· running"}</h2>
        {!finished && <span className="animate-pulse rounded-full bg-live/15 px-2 py-0.5 text-xs font-bold text-live">LIVE</span>}
      </div>
      <div className="space-y-1.5">
        {reveal.runners.map((r) => {
          const pos = place.get(r.i) ?? 0;
          // leaders (lower pos) get a small speed edge; spread grows with progress
          const lead = 1 - pos / n;
          const pct = Math.min(100, progress * (82 + lead * 16));
          const won = finished && pos === 0;
          return (
            <div key={r.i} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-xs font-bold text-muted">{r.i + 1}</span>
              <div className="relative h-6 flex-1 overflow-hidden rounded bg-bg">
                <div className="absolute inset-y-0 left-0 flex items-center transition-all duration-500 ease-linear" style={{ left: `calc(${pct}% - 14px)` }}>
                  <span className="text-base">🐎</span>
                </div>
                <span className="absolute right-1 top-1/2 -translate-y-1/2 truncate text-[11px] font-medium text-muted">{r.name}</span>
              </div>
              {won && <span className="shrink-0 text-xs font-bold text-volt">🏆</span>}
            </div>
          );
        })}
      </div>
      {finished && <p className="mt-2 text-sm font-semibold text-volt">🏆 {reveal.top3[0]} wins</p>}
    </section>
  );
}
