import { notFound } from "next/navigation";
import { Flag } from "@/components/Art";
import EventsView from "@/components/EventsView";
import SportTabs from "@/components/SportTabs";
import { LEAGUES, LEAGUE_BY_ID } from "@/lib/catalog";

export function generateStaticParams() {
  return LEAGUES.map((l) => ({ id: l.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const league = LEAGUE_BY_ID[(await params).id];
  return { title: league ? `${league.name} (${league.country})` : "League" };
}

export default async function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  const league = LEAGUE_BY_ID[(await params).id];
  if (!league) notFound();
  return (
    <>
      <SportTabs sport={league.sport} leagueId={league.id} />
      <h1 className="mb-4 flex flex-wrap items-center gap-x-3 font-display text-3xl font-bold uppercase tracking-wide">
        <Flag cc={league.cc} size={32} />
        {league.name} <span className="text-lg text-muted">{league.country}</span>
      </h1>
      <EventsView filter={`league=${league.id}`} />
    </>
  );
}
