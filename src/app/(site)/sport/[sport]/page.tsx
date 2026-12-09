import { notFound } from "next/navigation";
import EventsView from "@/components/EventsView";
import SportTabs from "@/components/SportTabs";
import { SPORTS, SPORT_ORDER } from "@/lib/catalog";
import type { SportId } from "@/lib/types";

export function generateStaticParams() {
  return SPORT_ORDER.map((sport) => ({ sport }));
}

export async function generateMetadata({ params }: { params: Promise<{ sport: string }> }) {
  const { sport } = await params;
  return { title: SPORTS[sport as SportId]?.name ?? "Sport" };
}

export default async function SportPage({ params }: { params: Promise<{ sport: string }> }) {
  const { sport } = await params;
  const config = SPORTS[sport as SportId];
  if (!config) notFound();
  return (
    <>
      <h1 className="sr-only">{config.name} betting</h1>
      <SportTabs sport={config.id} />
      <EventsView filter={`sport=${config.id}`} upcomingLimit={80} />
    </>
  );
}
