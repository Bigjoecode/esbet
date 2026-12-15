"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePoll } from "@/lib/hooks";
import type { SportEvent } from "@/lib/types";
import { DEFAULT_VIRTUAL, VIRTUAL_SPORTS, virtualByLeague } from "@/lib/virtuals";
import { ListSkeleton, LiveBadge } from "./EventList";
import Icon from "./Icon";
import OddsButton, { shortLabel } from "./OddsButton";
import TeamBadge from "./TeamBadge";

const clockTime = (ts: number) => new Date(ts).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The current time, refreshed every second, for countdowns. Null until the page is live in the browser. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function Teams({ event }: { event: SportEvent }) {
  return (
    <Link href={`/event/${event.id}`} className="group min-w-0 rounded-md">
      {[event.home, event.away].map((team, i) => (
        <div key={team} className="flex items-center gap-2 py-0.5">
          <TeamBadge team={team} size={20} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium group-hover:text-volt">{team}</span>
          {event.score && (
            <span className="font-display text-base font-bold tabular-nums text-volt">{event.score[i]}</span>
          )}
        </div>
      ))}
    </Link>
  );
}

/** A round that has kicked off: scores tick up while it plays, then stand as the result. */
function Scoreboard({ events }: { events: SportEvent[] }) {
  const live = events.some((e) => e.status === "live");
  return (
    <section aria-label={live ? "Round in play" : "Latest results"} className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between bg-surface-2/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
        <span>
          {live ? "In play" : "Results"} · <span className="text-ink">{clockTime(events[0].startTime)} round</span>
        </span>
        {live ? <LiveBadge clock={events[0].clock} /> : <span>Full time</span>}
      </div>
      <ul className="grid divide-line sm:grid-cols-2 sm:gap-x-px">
        {events.map((ev) => (
          <li key={ev.id} className="border-t border-line px-3 py-2 first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
            <Teams event={ev} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function VirtualsView() {
  const [league, setLeague] = useState(DEFAULT_VIRTUAL.league);
  const vs = virtualByLeague(league) ?? DEFAULT_VIRTUAL;
  const { data, error } = usePoll<{ events: SportEvent[] }>(`/api/events?league=${league}`, 3000);
  const now = useNow();
  const [picked, setPicked] = useState<number | null>(null);
  const [type, setType] = useState(vs.markets[0].type);

  const rounds = new Map<number, SportEvent[]>();
  for (const ev of data?.events ?? []) {
    const list = rounds.get(ev.startTime);
    if (list) list.push(ev);
    else rounds.set(ev.startTime, [ev]);
  }
  const all = [...rounds.entries()].sort((a, b) => a[0] - b[0]);
  const started = all.filter(([, list]) => list[0].status !== "upcoming");
  const upcoming = all.filter(([, list]) => list[0].status === "upcoming");
  const latest = started[started.length - 1]?.[1];
  const earlier = started.length > 1 ? started[started.length - 2][1] : null;
  // follow the next round unless the customer chose a later one that is still open
  const round = upcoming.find(([start]) => start === picked) ?? upcoming[0];

  function switchLeague(next: string) {
    const nextVs = virtualByLeague(next) ?? DEFAULT_VIRTUAL;
    setLeague(next);
    setType(nextVs.markets[0].type);
    setPicked(null);
  }

  return (
    <div className="mx-auto max-w-4xl">
      {VIRTUAL_SPORTS.length > 1 && (
        <div role="tablist" aria-label="Virtual sport" className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
          {VIRTUAL_SPORTS.map((v) => (
            <button
              key={v.league}
              type="button"
              role="tab"
              aria-selected={v.league === league}
              onClick={() => switchLeague(v.league)}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-bold uppercase tracking-wide transition-colors ${
                v.league === league ? "bg-volt text-bg" : "bg-surface-2 text-ink hover:bg-surface-3"
              }`}
            >
              <Icon name={v.sport === "basketball" ? "basketball" : "football"} size={18} />
              {v.name}
            </button>
          ))}
        </div>
      )}

      <div className="mb-5 overflow-hidden rounded-xl border border-line bg-gradient-to-br from-[#1d1638] via-surface to-surface p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-gold">{vs.tagline}</p>
        <h1 className="mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">{vs.name}</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">{vs.blurb}</p>
        {upcoming[0] && now !== null && (
          <p className="mt-3 text-sm font-semibold" aria-live="off">
            Next round in{" "}
            <span className="font-display text-2xl font-bold tabular-nums text-volt">{countdown(upcoming[0][0] - now)}</span>
          </p>
        )}
      </div>

      {!data ? (
        error ? (
          <p role="alert" className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">
            {error}
          </p>
        ) : (
          <ListSkeleton rows={4} />
        )
      ) : (
        <div className="space-y-6">
          {latest && <Scoreboard events={latest} />}

          {round && (
            <section aria-labelledby="virtual-bet">
              <h2 id="virtual-bet" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
                Bet on a round
              </h2>
              <div role="tablist" aria-label="Round" className="no-scrollbar mb-2 flex gap-1.5 relative overflow-x-auto">
                {upcoming.map(([start], i) => (
                  <button
                    key={start}
                    type="button"
                    role="tab"
                    aria-selected={round[0] === start}
                    onClick={() => setPicked(start)}
                    className={`h-10 shrink-0 rounded-lg px-3.5 text-sm font-bold tabular-nums transition-colors ${
                      round[0] === start ? "bg-volt text-bg" : "bg-surface-2 text-ink hover:bg-surface-3"
                    }`}
                  >
                    {clockTime(start)}
                    {i === 0 && <span className="ml-1.5 text-xs font-semibold opacity-70">Next</span>}
                  </button>
                ))}
              </div>
              <div role="tablist" aria-label="Market" className="no-scrollbar mb-3 flex gap-1.5 relative overflow-x-auto">
                {vs.markets.map((m) => (
                  <button
                    key={m.type}
                    type="button"
                    role="tab"
                    aria-selected={type === m.type}
                    onClick={() => setType(m.type)}
                    className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors ${
                      type === m.type ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {round[1].map((ev) => {
                  const market = ev.markets.find((m) => m.id.split(":")[0] === type);
                  return (
                    <li key={ev.id} className="grid gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] sm:items-center">
                      <Teams event={ev} />
                      <div className="flex items-center gap-1.5">
                        {market ? (
                          market.selections.map((sel) => (
                            <OddsButton key={sel.id} event={ev} market={market} selection={sel} label={shortLabel(market, sel)} />
                          ))
                        ) : (
                          <span className="flex-1 text-center text-xs text-muted">Not available</span>
                        )}
                        <Link
                          href={`/event/${ev.id}`}
                          aria-label={`All ${ev.marketCount} markets for ${ev.home} v ${ev.away}`}
                          className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-md text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                        >
                          +{ev.marketCount}
                          <Icon name="chevron" size={12} />
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {earlier && latest && latest[0].status === "live" && <Scoreboard events={earlier} />}

          <p className="text-xs leading-relaxed text-muted">
            Virtual matches are simulations, not real sport. Results are generated by the system and cannot be
            predicted. Bets settle as soon as the round ends.
          </p>
        </div>
      )}
    </div>
  );
}
