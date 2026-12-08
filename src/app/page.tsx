import Link from "next/link";
import EventsView from "@/components/EventsView";
import Icon from "@/components/Icon";
import SportTabs from "@/components/SportTabs";

export default function Home() {
  return (
    <>
      <section
        aria-label="Offers"
        className="no-scrollbar mb-5 flex snap-x snap-mandatory gap-3 overflow-x-auto"
      >
        <Link
          href="/promotions"
          className="relative min-w-[85%] snap-start overflow-hidden rounded-xl bg-volt p-5 text-bg sm:min-w-0 sm:flex-[1.4]"
        >
          <p className="text-xs font-bold uppercase tracking-widest opacity-70">Accumulator bonus</p>
          <p className="mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">
            Up to 50% extra
          </p>
          <p className="mt-2 max-w-xs text-sm font-medium opacity-80">
            Add 4 or more selections at odds 1.20+ and we boost your winnings.
          </p>
          <span className="mt-4 inline-flex h-10 items-center gap-1 rounded-md bg-bg px-4 text-sm font-bold text-ink">
            See the bonus table <Icon name="chevron" size={16} />
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 -right-4 font-display text-[11rem] font-bold leading-none text-bg/10"
          >
            50%
          </span>
        </Link>
        <Link
          href="/live"
          className="relative min-w-[85%] snap-start overflow-hidden rounded-xl border border-line bg-surface p-5 sm:min-w-0 sm:flex-1"
        >
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-live">
            <span className="h-2 w-2 animate-live rounded-full bg-live" aria-hidden="true" /> In play now
          </p>
          <p className="mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">Live betting</p>
          <p className="mt-2 max-w-xs text-sm text-muted">
            Odds update every few seconds as the match unfolds.
          </p>
          <span className="mt-4 inline-flex h-10 items-center gap-1 rounded-md bg-surface-3 px-4 text-sm font-bold">
            Go to live <Icon name="chevron" size={16} />
          </span>
        </Link>
      </section>

      <h1 className="sr-only">ESBet sportsbook</h1>
      <SportTabs sport="football" />
      <EventsView filter="sport=football" liveLimit={5} upcomingLimit={40} />
    </>
  );
}
