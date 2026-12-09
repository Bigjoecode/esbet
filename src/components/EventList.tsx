"use client";

import Link from "next/link";
import { useState } from "react";
import { LEAGUE_BY_ID } from "@/lib/catalog";
import { isCustomLeague } from "@/lib/custom";
import { kickoff } from "@/lib/format";
import type { SportEvent, SportId } from "@/lib/types";
import { Flag } from "./Art";
import Icon from "./Icon";
import OddsButton, { shortLabel } from "./OddsButton";
import TeamBadge from "./TeamBadge";

/** Market tabs per sport. A tab is shown when at least one listed match has that market type. */
const TABS: Record<SportId, { type: string; name: string }[]> = {
  football: [
    { type: "1x2", name: "1X2" },
    { type: "ou", name: "Over/Under" },
    { type: "btts", name: "GG/NG" },
    { type: "dc", name: "Double Chance" },
  ],
  basketball: [
    { type: "ml", name: "Winner" },
    { type: "hcp", name: "Handicap" },
    { type: "tot", name: "Total" },
  ],
  boxing: [
    { type: "1x2", name: "Fight Result" },
    { type: "ml", name: "Winner" },
    { type: "ou", name: "Total Rounds" },
  ],
  mma: [
    { type: "1x2", name: "Fight Result" },
    { type: "ml", name: "Winner" },
    { type: "ou", name: "Total Rounds" },
  ],
};

const marketType = (id: string) => id.split(":")[0];

export function LiveBadge({ clock }: { clock: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-live">
      <span className="h-1.5 w-1.5 animate-live rounded-full bg-live" aria-hidden="true" />
      <span className="sr-only">Live, </span>
      {clock ?? "LIVE"}
    </span>
  );
}

function EventRow({ event, type }: { event: SportEvent; type: string }) {
  const market = event.markets.find((m) => marketType(m.id) === type);
  const live = event.status === "live";
  const href = `/event/${event.id}`;
  return (
    <li className="grid gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] sm:items-center">
      <Link href={href} className="group min-w-0 rounded-md">
        <div className="mb-1 flex items-center gap-2 text-xs text-muted">
          {live ? <LiveBadge clock={event.clock} /> : <span>{kickoff(event.startTime)}</span>}
        </div>
        {[event.home, event.away].map((team, i) => (
          <div key={i} className="flex items-center gap-2 py-0.5">
            <TeamBadge team={team} size={20} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium group-hover:text-volt">{team}</span>
            {event.score && (
              <span className="font-display text-base font-bold tabular-nums text-volt">
                {event.score[i]}
              </span>
            )}
          </div>
        ))}
      </Link>
      <div className="flex items-center gap-1.5">
        {market ? (
          market.selections.map((sel) => (
            <OddsButton key={sel.id} event={event} market={market} selection={sel} label={shortLabel(market, sel)} />
          ))
        ) : (
          <span className="flex-1 text-center text-xs text-muted">Not available</span>
        )}
        <Link
          href={href}
          aria-label={`All ${event.marketCount} markets for ${event.home} v ${event.away}`}
          className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-md text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          +{event.marketCount}
          <Icon name="chevron" size={12} />
        </Link>
      </div>
    </li>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-[84px] rounded-lg" />
      ))}
    </div>
  );
}

export default function EventList({
  sport,
  events,
  title,
  action,
}: {
  sport: SportId;
  events: SportEvent[];
  title: string;
  action?: React.ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const tabs = TABS[sport].filter((t) => events.some((ev) => ev.markets.some((m) => marketType(m.id) === t.type)));
  const type = tabs.some((t) => t.type === picked) ? picked! : (tabs[0]?.type ?? TABS[sport][0].type);

  // keep league order as first seen, so live and soonest fixtures stay on top
  const groups = new Map<string, SportEvent[]>();
  for (const ev of events) {
    const list = groups.get(ev.leagueId);
    if (list) list.push(ev);
    else groups.set(ev.leagueId, [ev]);
  }

  return (
    <section aria-label={title}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold uppercase tracking-wide">{title}</h2>
        {action}
      </div>
      <div role="tablist" aria-label="Market" className="no-scrollbar mb-3 flex gap-1.5 relative overflow-x-auto">
        {tabs.map(({ type: t, name }) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={type === t}
            onClick={() => setPicked(t)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors ${
              type === t ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {[...groups.entries()].map(([leagueId, list]) => (
          <div key={leagueId} className="overflow-hidden rounded-lg border border-line bg-surface">
            <Link
              href={isCustomLeague(leagueId) ? "/specials" : `/league/${leagueId}`}
              className="flex items-center justify-between bg-surface-2/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted hover:text-ink"
            >
              <span className="flex items-center gap-2">
                <Flag cc={LEAGUE_BY_ID[leagueId]?.cc ?? (isCustomLeague(leagueId) ? "world" : "eu")} size={18} />
                <span>
                  {list[0].country} · <span className="text-ink">{list[0].leagueName}</span>
                </span>
              </span>
              <Icon name="chevron" size={14} />
            </Link>
            <ul className="divide-y divide-line">
              {list.map((ev) => (
                <EventRow key={ev.id} event={ev} type={type} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
