"use client";

import Link from "next/link";
import { SPORTS, SPORT_ORDER } from "@/lib/catalog";
import { usePoll } from "@/lib/hooks";
import type { SportEvent, SportId } from "@/lib/types";
import EventList, { ListSkeleton } from "./EventList";

interface EventsResponse {
  events: SportEvent[];
  total: number;
}

function bySport(events: SportEvent[]): [SportId, SportEvent[]][] {
  return SPORT_ORDER.map((id): [SportId, SportEvent[]] => [id, events.filter((e) => e.sport === id)]).filter(
    ([, list]) => list.length > 0,
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-muted">
      {children}
    </p>
  );
}

/**
 * Live and upcoming fixtures for a filter (sport, league, or everything).
 * Live prices refresh every few seconds; pre-match prices every 30 seconds.
 */
export default function EventsView({
  filter = "",
  show = "both",
  liveLimit,
  upcomingLimit,
  quiet,
}: {
  /** show nothing at all, not a notice, while loading or when there is nothing to list */
  quiet?: boolean;
  /** query string fragment such as "sport=football" or "league=eng-pl" */
  filter?: string;
  show?: "both" | "live";
  liveLimit?: number;
  upcomingLimit?: number;
}) {
  const q = (status: string, limit?: number) =>
    `/api/events?status=${status}${filter ? `&${filter}` : ""}${limit ? `&limit=${limit}` : ""}`;
  const live = usePoll<EventsResponse>(q("live", liveLimit), 5000);
  const upcoming = usePoll<EventsResponse>(show === "both" ? q("upcoming", upcomingLimit) : null, 30000);

  const liveEvents = live.data?.events ?? [];
  const upcomingEvents = upcoming.data?.events ?? [];
  const loading = live.loading || upcoming.loading;
  const error = (!live.data && live.error) || (show === "both" && !upcoming.data && upcoming.error);

  if (quiet && (loading || error || (liveEvents.length === 0 && upcomingEvents.length === 0))) return null;
  if (loading) return <ListSkeleton />;
  if (error) return <Notice>{error}</Notice>;
  if (liveEvents.length === 0 && upcomingEvents.length === 0) {
    return (
      <Notice>
        {show === "live" ? "No matches are in play right now. " : "No fixtures here at the moment. "}
        <Link href="/" className="font-semibold text-volt hover:underline">
          Browse all sports
        </Link>
      </Notice>
    );
  }

  const moreLive = live.data && liveLimit && live.data.total > liveEvents.length;
  return (
    <div className="space-y-8">
      {bySport(liveEvents).map(([sport, list]) => (
        <EventList
          key={`live-${sport}`}
          sport={sport}
          events={list}
          title={`Live ${SPORTS[sport].name}`}
          action={
            moreLive ? (
              <Link href="/live" className="text-sm font-semibold text-volt hover:underline">
                All {live.data?.total} live
              </Link>
            ) : undefined
          }
        />
      ))}
      {bySport(upcomingEvents).map(([sport, list]) => (
        <EventList key={`up-${sport}`} sport={sport} events={list} title={`Upcoming ${SPORTS[sport].name}`} />
      ))}
    </div>
  );
}
