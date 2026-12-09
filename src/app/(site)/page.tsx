import Link from "next/link";
import { FieldArt, Flag } from "@/components/Art";
import EventsView from "@/components/EventsView";
import Icon from "@/components/Icon";
import SportTabs from "@/components/SportTabs";
import TeamBadge from "@/components/TeamBadge";
import { visibleLeagues } from "@/lib/catalog";
import { CUSTOM_LEAGUE } from "@/lib/custom";

export default function Home() {
  return (
    <>
      <section
        aria-label="Offers"
        className="no-scrollbar mb-5 flex snap-x snap-mandatory gap-3 relative overflow-x-auto"
      >
        <Link
          href="/promotions"
          className="relative min-w-[85%] snap-start overflow-hidden rounded-xl bg-volt p-5 text-bg sm:min-w-0 sm:flex-[1.4]"
        >
          <FieldArt className="text-bg/10" />
          <p className="relative text-xs font-bold uppercase tracking-widest opacity-70">Accumulator bonus</p>
          <p className="relative mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">
            Up to 50% extra
          </p>
          <p className="relative mt-2 max-w-xs text-sm font-medium opacity-80">
            Add 4 or more selections at odds 1.20+ and we boost your winnings.
          </p>
          <span className="relative mt-4 inline-flex h-10 items-center gap-1 rounded-md bg-bg px-4 text-sm font-bold text-ink">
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
          className="relative min-w-[85%] snap-start overflow-hidden rounded-xl border border-line bg-gradient-to-br from-[#2a1016] via-surface to-surface p-5 sm:min-w-0 sm:flex-1"
        >
          <span aria-hidden="true" className="absolute bottom-3 right-3 flex -space-x-5">
            <TeamBadge team="Paris Saint-Germain" size={76} />
            <TeamBadge team="Real Madrid" size={76} />
          </span>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-live">
            <span className="h-2 w-2 animate-live rounded-full bg-live" aria-hidden="true" /> In play now
          </p>
          <p className="mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">Live betting</p>
          <p className="mt-2 max-w-[13rem] text-sm text-muted">
            Odds update every few seconds as the match unfolds.
          </p>
          <span className="mt-4 inline-flex h-10 items-center gap-1 rounded-md bg-surface-3 px-4 text-sm font-bold">
            Go to live <Icon name="chevron" size={16} />
          </span>
        </Link>
        <Link
          href="/virtuals"
          className="relative min-w-[85%] snap-start overflow-hidden rounded-xl border border-line bg-gradient-to-br from-[#1d1638] via-surface to-surface p-5 sm:min-w-0 sm:flex-1"
        >
          <span aria-hidden="true" className="absolute bottom-3 right-3 flex -space-x-5">
            <TeamBadge team="Brooklyn Lions" size={76} />
            <TeamBadge team="Austin Comets" size={76} />
          </span>
          <p className="text-xs font-bold uppercase tracking-widest text-gold">Every 3 minutes</p>
          <p className="mt-1 font-display text-4xl font-bold uppercase leading-none sm:text-5xl">Virtuals</p>
          <p className="mt-2 max-w-[13rem] text-sm text-muted">Non-stop virtual football, day and night.</p>
          <span className="mt-4 inline-flex h-10 items-center gap-1 rounded-md bg-surface-3 px-4 text-sm font-bold">
            Play now <Icon name="chevron" size={16} />
          </span>
        </Link>
      </section>

      <h1 className="sr-only">ESBet sportsbook</h1>
      <SportTabs sport="football" />

      <section aria-labelledby="top-leagues" className="mb-6">
        <h2 id="top-leagues" className="mb-2 font-display text-xl font-bold uppercase tracking-wide">
          Top leagues
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {visibleLeagues(Boolean(process.env.ODDS_API_KEY)).filter((l) => l.top).map((l) => (
            <li key={l.id}>
              <Link
                href={`/league/${l.id}`}
                className="flex h-14 items-center gap-3 rounded-lg border border-line bg-surface px-3 transition-colors hover:border-volt"
              >
                <Flag cc={l.cc} size={28} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{l.name}</span>
                  <span className="block truncate text-xs text-muted">{l.country}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {/* house matches in other sports, so they are on the front page too; football ones are in the list below */}
      <div className="mb-8 empty:hidden">
        <EventsView filter={`league=${CUSTOM_LEAGUE}&exceptSport=football`} quiet />
      </div>
      <EventsView filter="sport=football" liveLimit={5} upcomingLimit={40} />
    </>
  );
}
