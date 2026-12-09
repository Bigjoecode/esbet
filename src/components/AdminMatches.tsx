"use client";

import { useCallback, useEffect, useState } from "react";
import { LEAGUES, SPORTS, SPORT_ORDER } from "@/lib/catalog";
import { dateTime, oddsText } from "@/lib/format";
import { actions } from "@/lib/store";
import type { SportId } from "@/lib/types";

/* Shapes returned by /api/admin/data?view=matches (see src/lib/server/matches.ts). */
interface Outcome {
  id: string;
  label: string;
  odds: number | null;
}
interface MatchMarket {
  id: string;
  name: string;
  selections: Outcome[];
}
interface Match {
  id: string;
  sport: SportId;
  league: string;
  home: string;
  away: string;
  startTime: number;
  state: "upcoming" | "awaiting result" | "settled" | "cancelled";
  markets: MatchMarket[];
  results: Record<string, string>;
  score: [number, number] | null;
  openBets: number;
}

/** A real fight from the odds feed that has started: the feed gives no result, so staff do. */
interface Fight {
  id: string;
  sport: SportId;
  home: string;
  away: string;
  startTime: number;
  voidsAt: number;
}

/** A market while it is being edited: odds are text until saved. */
interface DraftMarket {
  id: string;
  name: string;
  selections: { id: string; label: string; odds: string }[];
}
interface Draft {
  id?: string;
  sport: SportId;
  league: string;
  home: string;
  away: string;
  start: string;
  markets: DraftMarket[];
}

const input = "h-10 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink";
const btn = "h-9 shrink-0 rounded-md border border-line px-3 text-sm font-semibold transition-colors hover:border-muted disabled:opacity-50";
const dangerBtn = "h-9 shrink-0 rounded-md border border-down/50 px-3 text-sm font-semibold text-down transition-colors hover:bg-down/10 disabled:opacity-50";
const primary = "h-10 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";
const STATE_CLS: Record<Match["state"], string> = {
  upcoming: "bg-up/15 text-up",
  "awaiting result": "bg-gold/15 text-gold",
  settled: "bg-surface-3 text-muted",
  cancelled: "bg-down/15 text-down",
};

/** Ready-made markets. Their outcome ids are the ones the match lists and bet slip already understand. */
const TEMPLATES: { type: string; label: string; make: (line: string) => DraftMarket }[] = [
  { type: "1x2", label: "Match result (home, draw, away)", make: () => ({ id: "1x2", name: "Match Result", selections: [{ id: "1", label: "", odds: "" }, { id: "X", label: "Draw", odds: "" }, { id: "2", label: "", odds: "" }] }) },
  { type: "ml", label: "Winner (no draw)", make: () => ({ id: "ml", name: "Winner", selections: [{ id: "1", label: "", odds: "" }, { id: "2", label: "", odds: "" }] }) },
  { type: "ou", label: "Over / Under", make: (line) => ({ id: `ou:${line}`, name: `Over/Under ${line}`, selections: [{ id: "over", label: `Over ${line}`, odds: "" }, { id: "under", label: `Under ${line}`, odds: "" }] }) },
  { type: "btts", label: "Both teams to score", make: () => ({ id: "btts", name: "Both Teams To Score", selections: [{ id: "yes", label: "Yes", odds: "" }, { id: "no", label: "No", odds: "" }] }) },
];

const isSide = (m: DraftMarket, selId: string) => (m.id === "1x2" || m.id === "ml") && (selId === "1" || selId === "2");
/** datetime-local value for a time, in the browser's own time zone. */
const localValue = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};
const blank = (): Draft => ({ sport: "football", league: "ESBet Specials", home: "", away: "", start: localValue(Date.now() + 86_400_000), markets: [TEMPLATES[0].make("")] });

async function act(body: Record<string, unknown>, done: string): Promise<unknown> {
  try {
    const res = await fetch("/api/admin/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

function MatchForm({ initial, onDone, onCancel }: { initial: Draft; onDone: () => void; onCancel: () => void }) {
  const [d, setD] = useState(initial);
  const [line, setLine] = useState("2.5");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setD((cur) => ({ ...cur, ...patch }));
  const setMarket = (i: number, patch: Partial<DraftMarket>) => set({ markets: d.markets.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const setSel = (i: number, j: number, patch: Partial<DraftMarket["selections"][number]>) =>
    setMarket(i, { selections: d.markets[i].selections.map((s, k) => (k === j ? { ...s, ...patch } : s)) });

  function add(type: string) {
    if (type === "custom") {
      const n = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((k) => !d.markets.some((m) => m.id === `m${k}`)) ?? 1;
      return set({ markets: [...d.markets, { id: `m${n}`, name: "", selections: [{ id: "s1", label: "", odds: "" }, { id: "s2", label: "", odds: "" }] }] });
    }
    const made = TEMPLATES.find((t) => t.type === type)!.make(line);
    if (type === "ou" && !/^\d{1,3}(\.5)?$/.test(line)) return actions.toast("Enter the line as a number such as 2.5 or 8.5.", "error");
    if (d.markets.some((m) => m.id === made.id)) return actions.toast("That market is already on this match.", "error");
    set({ markets: [...d.markets, made] });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const startTime = new Date(d.start).getTime();
    if (!Number.isFinite(startTime)) return actions.toast("Choose the start date and time.", "error");
    setBusy(true);
    const match = {
      id: d.id,
      sport: d.sport,
      league: d.league,
      home: d.home,
      away: d.away,
      startTime,
      markets: d.markets.map((m) => ({
        id: m.id,
        name: m.name,
        selections: m.selections.map((s) => ({ id: s.id, label: isSide(m, s.id) ? (s.id === "1" ? d.home : d.away) : s.label, odds: Number(s.odds) })),
      })),
    };
    const ok = await act({ action: "saveMatch", match }, d.id ? "Match updated." : "Match created. It is open for betting.");
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-display text-xl font-bold uppercase tracking-wide">{d.id ? "Change match" : "New match"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Sport
          <select value={d.sport} onChange={(e) => set({ sport: e.target.value as SportId })} className={`${input} mt-1`}>
            {SPORT_ORDER.map((id) => (
              <option key={id} value={id}>
                {SPORTS[id].name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          League or competition name
          <input list="match-leagues" value={d.league} maxLength={40} onChange={(e) => set({ league: e.target.value })} className={`${input} mt-1`} />
          <datalist id="match-leagues">
            {LEAGUES.filter((l) => l.sport === d.sport).map((l) => (
              <option key={l.id} value={l.name} />
            ))}
          </datalist>
          <span className="mt-1 block font-normal">
            Pick an existing league (for example Premier League) to list the match with that league&apos;s other fixtures, or type
            your own name.
          </span>
        </label>
        <label className="text-xs font-medium text-muted">
          Home team or first fighter
          <input required value={d.home} maxLength={40} onChange={(e) => set({ home: e.target.value })} className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-medium text-muted">
          Away team or second fighter
          <input required value={d.away} maxLength={40} onChange={(e) => set({ away: e.target.value })} className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-medium text-muted">
          Starts (your local time). Betting closes at this time.
          <input required type="datetime-local" value={d.start} onChange={(e) => set({ start: e.target.value })} className={`${input} mt-1`} />
        </label>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Markets and odds</h3>
        {d.markets.map((m, i) => (
          <fieldset key={m.id} className="rounded-md border border-line bg-bg p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              {m.id.startsWith("m") ? (
                <input
                  aria-label="Market name"
                  placeholder="Market name, for example: First goalscorer"
                  value={m.name}
                  maxLength={40}
                  onChange={(e) => setMarket(i, { name: e.target.value })}
                  className={input}
                />
              ) : (
                <legend className="text-sm font-semibold">{m.name}</legend>
              )}
              <button type="button" className={dangerBtn} onClick={() => set({ markets: d.markets.filter((_, k) => k !== i) })}>
                Remove
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {m.selections.map((s, j) => (
                <div key={s.id} className="flex items-end gap-2">
                  {m.id.startsWith("m") ? (
                    <input aria-label={`Outcome ${j + 1} name`} placeholder={`Outcome ${j + 1}`} value={s.label} maxLength={40} onChange={(e) => setSel(i, j, { label: e.target.value })} className={input} />
                  ) : (
                    <span className="min-w-0 flex-1 truncate pb-2.5 text-sm">{isSide(m, s.id) ? (s.id === "1" ? d.home || "Home" : d.away || "Away") : s.label}</span>
                  )}
                  <input
                    aria-label={`Odds for ${s.label || `outcome ${j + 1}`}`}
                    placeholder="Odds"
                    inputMode="decimal"
                    value={s.odds}
                    onChange={(e) => setSel(i, j, { odds: e.target.value.replace(/[^\d.]/g, "").slice(0, 7) })}
                    className={`${input} w-24 shrink-0 font-semibold tabular-nums`}
                  />
                </div>
              ))}
            </div>
            {m.id.startsWith("m") && (
              <div className="mt-2 flex gap-2">
                {m.selections.length < 8 && (
                  <button type="button" className={btn} onClick={() => setMarket(i, { selections: [...m.selections, { id: `s${Math.max(...m.selections.map((s) => Number(s.id.slice(1)))) + 1}`, label: "", odds: "" }] })}>
                    Add outcome
                  </button>
                )}
                {m.selections.length > 2 && (
                  <button type="button" className={btn} onClick={() => setMarket(i, { selections: m.selections.slice(0, -1) })}>
                    Remove last outcome
                  </button>
                )}
              </div>
            )}
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">Add a market:</span>
          <button type="button" className={btn} onClick={() => add("1x2")}>
            Match result
          </button>
          <button type="button" className={btn} onClick={() => add("ml")}>
            Winner
          </button>
          <span className="flex items-center gap-1">
            <button type="button" className={btn} onClick={() => add("ou")}>
              Over / Under
            </button>
            <input aria-label="Over / Under line" value={line} onChange={(e) => setLine(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))} className={`${input} h-9 w-16 tabular-nums`} />
          </span>
          <button type="button" className={btn} onClick={() => add("btts")}>
            Both teams to score
          </button>
          <button type="button" className={btn} onClick={() => add("custom")}>
            Your own market
          </button>
        </div>
        <p className="text-xs text-muted">
          Odds are decimal: 2.50 pays $2.50 for every $1 staked. You set every price yourself, so check them: nothing here
          adds a margin for you.
        </p>
      </div>

      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Saving…" : d.id ? "Save changes" : "Create match"}
        </button>
        <button type="button" className={`${btn} h-10`} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Enter the result: the winner of each market. This pays the bets, so it is confirmed first. */
function SettleForm({ match, onDone, onCancel }: { match: Match; onDone: () => void; onCancel: () => void }) {
  const [winners, setWinners] = useState<Record<string, string>>({});
  const [score, setScore] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const complete = match.markets.every((m) => winners[m.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const summary = match.markets
      .map((m) => `${m.name}: ${winners[m.id] === "void" ? "VOID (stakes returned)" : m.selections.find((s) => s.id === winners[m.id])?.label}`)
      .join("\n");
    if (!window.confirm(`Settle ${match.home} v ${match.away} with this result?\n\n${summary}\n\n${match.openBets} open bets will be paid or lost at once. This cannot be changed afterwards.`)) return;
    setBusy(true);
    const ok = await act({ action: "settleMatch", id: match.id, winners, score: score[0] !== "" && score[1] !== "" ? score.map(Number) : null }, "Result saved and bets settled.");
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-md border border-gold/40 bg-gold/5 p-3">
      <p className="text-sm font-semibold">Set the result</p>
      {match.markets.map((m) => (
        <label key={m.id} className="block text-xs font-medium text-muted">
          {m.name}: which outcome won?
          <select required value={winners[m.id] ?? ""} onChange={(e) => setWinners({ ...winners, [m.id]: e.target.value })} className={`${input} mt-1`}>
            <option value="">Choose the winner</option>
            {m.selections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} wins
              </option>
            ))}
            <option value="void">Void this market (return stakes)</option>
          </select>
        </label>
      ))}
      {SPORTS[match.sport]?.model !== "fight" && (
      <div className="flex items-end gap-2">
        <label className="text-xs font-medium text-muted">
          Final score, {match.home} (optional)
          <input inputMode="numeric" value={score[0]} onChange={(e) => setScore([e.target.value.replace(/\D/g, "").slice(0, 3), score[1]])} className={`${input} mt-1 w-24`} />
        </label>
        <label className="text-xs font-medium text-muted">
          {match.away}
          <input inputMode="numeric" value={score[1]} onChange={(e) => setScore([score[0], e.target.value.replace(/\D/g, "").slice(0, 3)])} className={`${input} mt-1 w-24`} />
        </label>
      </div>
      )}
      <p className="text-xs text-muted">Bets are decided by the winners you choose above. A score, where you enter one, is only shown to customers.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !complete} className={primary}>
          {busy ? "Settling…" : "Save result and settle bets"}
        </button>
        <button type="button" className={`${btn} h-10`} onClick={onCancel}>
          Not now
        </button>
      </div>
    </form>
  );
}

function FightResults({ tick }: { tick: number }) {
  const [fights, setFights] = useState<Fight[]>([]);
  const [own, setOwn] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/data?view=fights", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((body) => !cancelled && setFights(Array.isArray(body.data) ? body.data : []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tick, own]);

  async function settle(f: Fight, winner: "1" | "2" | "X" | "void") {
    const outcome = winner === "1" ? `${f.home} won` : winner === "2" ? `${f.away} won` : winner === "X" ? "it was a draw" : "no contest: every bet is void and stakes go back";
    if (!window.confirm(`${f.home} v ${f.away}\n\nRecord that ${outcome}?\n\nBets on this fight are settled at once. This cannot be changed afterwards.`)) return;
    if (await act({ action: "settleFight", id: f.id, winner }, "Result saved and bets settled.")) setOwn((n) => n + 1);
  }

  if (fights.length === 0) return null;
  return (
    <section aria-labelledby="fight-results" className="rounded-lg border border-gold/40 bg-gold/5 p-4">
      <h2 id="fight-results" className="font-display text-xl font-bold uppercase tracking-wide">
        Fights waiting for a result
      </h2>
      <p className="mt-1 text-sm text-muted">
        These are real boxing and MMA fights from the odds feed. The feed does not report who won, so you record it
        here. A fight left without a result is refunded automatically after four days.
      </p>
      <ul className="mt-3 divide-y divide-line">
        {fights.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {f.home} v {f.away}
              </p>
              <p className="text-xs text-muted">
                {SPORTS[f.sport]?.name} · started {dateTime(f.startTime)} · refunds {dateTime(f.voidsAt)} if not settled
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={btn} onClick={() => settle(f, "1")}>
                {f.home} won
              </button>
              <button type="button" className={btn} onClick={() => settle(f, "2")}>
                {f.away} won
              </button>
              <button type="button" className={btn} onClick={() => settle(f, "X")}>
                Draw
              </button>
              <button type="button" className={dangerBtn} onClick={() => settle(f, "void")}>
                No contest
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Back office: matches staff create themselves, with their own odds and results. */
export default function MatchesTab() {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/data?view=matches", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json() }))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setMatches(body.data);
        else setError(body.error ?? "Could not load");
      })
      .catch(() => !cancelled && setError("Connection problem. Try again."));
    return () => {
      cancelled = true;
    };
  }, [tick]);

  async function cancel(m: Match) {
    if (!window.confirm(`Cancel ${m.home} v ${m.away}?\n\nEvery bet on it becomes void and ${m.openBets} open bets get their stake back. This cannot be undone.`)) return;
    if (await act({ action: "cancelMatch", id: m.id }, "Match cancelled. Stakes returned.")) reload();
  }

  const edit = (m: Match): Draft => ({
    id: m.id,
    sport: m.sport,
    league: m.league,
    home: m.home,
    away: m.away,
    start: localValue(m.startTime),
    markets: m.markets.map((mk) => ({ id: mk.id, name: mk.name, selections: mk.selections.map((s) => ({ id: s.id, label: s.label, odds: String(s.odds ?? "") })) })),
  });

  if (editing) {
    return (
      <MatchForm
        initial={editing}
        onCancel={() => setEditing(null)}
        onDone={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }
  if (!matches) {
    return error ? (
      <p role="alert" className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-down">
        {error}
      </p>
    ) : (
      <div className="skeleton h-40 rounded-lg" aria-hidden="true" />
    );
  }

  return (
    <div className="space-y-4">
      <FightResults tick={tick} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted">
          Your own matches, with your own odds. Customers find them under Specials and in each sport&apos;s list. Betting
          closes at the start time; the match then waits here for you to set the result.
        </p>
        <button type="button" className={primary} onClick={() => setEditing(blank())}>
          New match
        </button>
      </div>
      {matches.length === 0 && <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">No matches yet. Create your first one.</p>}
      {matches.map((m) => (
        <article key={m.id} className="rounded-lg border border-line bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold">
                {m.home} v {m.away}
                {m.score && (
                  <span className="ml-2 tabular-nums text-volt">
                    {m.score[0]}:{m.score[1]}
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted">
                {SPORTS[m.sport]?.name} · {m.league} · {dateTime(m.startTime)} · {m.openBets} open bets
              </p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold capitalize ${STATE_CLS[m.state]}`}>{m.state}</span>
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {m.markets.map((mk) => (
              <li key={mk.id}>
                <span className="text-muted">{mk.name}: </span>
                {mk.selections.map((s, i) => (
                  <span key={s.id} className={m.results[mk.id] === s.id ? "font-bold text-up" : ""}>
                    {i > 0 && <span className="text-muted"> · </span>}
                    {s.label} <span className="tabular-nums">{s.odds ? oddsText(s.odds) : ""}</span>
                  </span>
                ))}
                {m.results[mk.id] === "void" && <span className="font-semibold text-muted"> · void</span>}
              </li>
            ))}
          </ul>
          {(m.state === "upcoming" || m.state === "awaiting result") && settling !== m.id && (
            <div className="mt-3 flex flex-wrap gap-2">
              {m.state === "upcoming" && (
                <button type="button" className={btn} onClick={() => setEditing(edit(m))}>
                  Change match or odds
                </button>
              )}
              {m.state === "awaiting result" && (
                <button type="button" className={primary} onClick={() => setSettling(m.id)}>
                  Set result
                </button>
              )}
              <button type="button" className={dangerBtn} onClick={() => cancel(m)}>
                Cancel match
              </button>
            </div>
          )}
          {settling === m.id && (
            <SettleForm
              match={m}
              onCancel={() => setSettling(null)}
              onDone={() => {
                setSettling(null);
                reload();
              }}
            />
          )}
        </article>
      ))}
      <p className="text-xs text-muted">Showing the latest 100 matches.</p>
    </div>
  );
}
