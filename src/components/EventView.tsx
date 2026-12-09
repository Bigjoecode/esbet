"use client";

import Link from "next/link";
import { useState } from "react";
import { isFightSport, LEAGUE_BY_ID } from "@/lib/catalog";
import { fightResult } from "@/lib/fights";
import { isCustomLeague } from "@/lib/custom";
import { isVirtualId } from "@/lib/virtuals";
import { kickoff } from "@/lib/format";
import { usePoll } from "@/lib/hooks";
import type { Market, SportEvent } from "@/lib/types";
import { FieldArt, Flag } from "./Art";
import { ListSkeleton, LiveBadge } from "./EventList";
import Icon from "./Icon";
import OddsButton from "./OddsButton";
import TeamBadge from "./TeamBadge";

const GROUPS: { id: "all" | Market["group"]; label: string }[] = [
  { id: "all", label: "All" },
  { id: "main", label: "Main" },
  { id: "goals", label: "Totals" },
  { id: "handicap", label: "Handicap" },
  { id: "other", label: "Other" },
];

export default function EventView({ id }: { id: string }) {
  const { data, error, loading } = usePoll<{ event: SportEvent }>(`/api/events/${id}`, 4000);
  const [group, setGroup] = useState<(typeof GROUPS)[number]["id"]>("all");

  if (loading) return <ListSkeleton rows={4} />;
  if (!data) {
    return (
      <div className="rounded-lg border border-line bg-surface px-4 py-10 text-center">
        <p className="text-sm text-muted">{error ?? "This match could not be found."}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-semibold text-volt hover:underline">
          Back to all sports
        </Link>
      </div>
    );
  }

  const ev = data.event;
  const live = ev.status === "live";
  const finished = ev.status === "finished";
  const groups = GROUPS.filter((g) => g.id === "all" || ev.markets.some((m) => m.group === g.id));
  const markets = ev.markets.filter((m) => group === "all" || m.group === group);

  return (
    <>
      <Link
        href={isVirtualId(ev.id) ? "/virtuals" : isCustomLeague(ev.leagueId) ? "/specials" : `/league/${ev.leagueId}`}
        className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-ink"
      >
        <Icon name="back" size={16} />
        <Flag cc={LEAGUE_BY_ID[ev.leagueId]?.cc ?? "eu"} size={18} />
        {ev.country} · {ev.leagueName}
      </Link>

      <section
        aria-label="Scoreboard"
        className="relative mb-5 overflow-hidden rounded-xl border border-line bg-gradient-to-b from-[#12301f] to-surface p-5"
      >
        {!isFightSport(ev.sport) && <FieldArt className="text-white/[0.07]" />}
        <div className="relative mb-4 flex justify-center text-sm">
          {live ? (
            <LiveBadge clock={ev.clock} />
          ) : finished ? (
            <span className="font-semibold text-muted">Full time</span>
          ) : (
            <span className="text-muted">{kickoff(ev.startTime)}</span>
          )}
        </div>
        <h1 className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <span className="flex flex-col items-center gap-2 font-display text-xl font-bold uppercase leading-tight sm:text-2xl">
            <TeamBadge team={ev.home} size={64} />
            {ev.home}
          </span>
          {ev.score && isFightSport(ev.sport) ? (
            <span className="max-w-[11rem] text-sm font-semibold text-volt" aria-live="polite">
              {fightResult(ev.score, ev.home, ev.away)}
            </span>
          ) : ev.score ? (
            <span className="font-display text-5xl font-bold tabular-nums text-volt" aria-live="polite">
              {ev.score[0]}
              <span className="mx-2 text-muted">:</span>
              {ev.score[1]}
            </span>
          ) : (
            <span className="font-display text-2xl font-bold text-muted">VS</span>
          )}
          <span className="flex flex-col items-center gap-2 font-display text-xl font-bold uppercase leading-tight sm:text-2xl">
            <TeamBadge team={ev.away} size={64} />
            {ev.away}
          </span>
        </h1>
      </section>

      {finished ? (
        <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">
          This match has finished and betting is closed.
        </p>
      ) : live && (/^[xvc]-/.test(ev.id) || isFightSport(ev.sport)) ? (
        <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">
          {isFightSport(ev.sport)
            ? "This bout is under way. Betting closed at the first bell."
            : "This match has kicked off. Betting closed at kick-off; in-play betting is not available on it."}
        </p>
      ) : (
        <>
          <div role="tablist" aria-label="Market group" className="no-scrollbar mb-4 flex gap-1.5 relative overflow-x-auto">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={group === g.id}
                onClick={() => setGroup(g.id)}
                className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors ${
                  group === g.id ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {markets.map((m) => (
              <section key={m.id} aria-label={m.name} className="rounded-lg border border-line bg-surface p-3">
                <h2 className="mb-2.5 flex items-center justify-between text-sm font-semibold">
                  {m.name}
                  {m.suspended && <span className="text-xs font-medium text-muted">Suspended</span>}
                </h2>
                <div className="flex gap-1.5">
                  {m.selections.map((sel) => (
                    <OddsButton key={sel.id} event={ev} market={m} selection={sel} label={sel.label} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
