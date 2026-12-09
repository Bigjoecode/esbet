import type { Metadata } from "next";
import EventsView from "@/components/EventsView";
import SportTabs from "@/components/SportTabs";
import { CUSTOM_LEAGUE } from "@/lib/custom";

export const metadata: Metadata = { title: "Specials", description: "ESBet Specials: matches and odds set by our own traders." };

export default function SpecialsPage() {
  return (
    <>
      <SportTabs sport="football" specials />
      <h1 className="mb-1 font-display text-3xl font-bold uppercase tracking-wide">Specials</h1>
      <p className="mb-4 text-sm text-muted">Matches priced by our own traders. Betting closes when each one starts.</p>
      <EventsView filter={`league=${CUSTOM_LEAGUE}`} upcomingLimit={80} />
    </>
  );
}
