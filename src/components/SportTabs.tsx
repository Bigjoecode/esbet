import Link from "next/link";
import { SPORTS, SPORT_ORDER, visibleLeagues } from "@/lib/catalog";
import type { SportId } from "@/lib/types";
import { Flag } from "./Art";
import Icon, { type IconName } from "./Icon";

/** Sport switcher plus league chips. Gives phones the navigation the desktop sidebar provides. */
export default function SportTabs({ sport, leagueId, specials }: { sport: SportId; leagueId?: string; specials?: boolean }) {
  const visible = visibleLeagues(Boolean(process.env.ODDS_API_KEY));
  const leagues = visible.filter((l) => l.sport === sport);
  // a sport with nothing to show (boxing, when only real-feed leagues are listed) gets no tab
  const sports = SPORT_ORDER.filter((id) => visible.some((l) => l.sport === id));
  const chip = (active: boolean) =>
    `flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors ${
      active ? "border-volt text-volt" : "border-line text-muted hover:text-ink"
    }`;
  return (
    <div className="mb-5 space-y-3">
      <nav aria-label="Sports" className="no-scrollbar flex gap-2 overflow-x-auto">
        {sports.map((id) => {
          const active = id === sport && !specials;
          return (
            <Link
              key={id}
              href={`/sport/${id}`}
              aria-current={active ? "page" : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors ${
                active ? "bg-volt text-bg" : "bg-surface-2 text-ink hover:bg-surface-3"
              }`}
            >
              <Icon name={id as IconName} size={18} />
              {SPORTS[id].name}
            </Link>
          );
        })}
        <Link
          href="/specials"
          aria-current={specials ? "page" : undefined}
          className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors ${
            specials ? "bg-volt text-bg" : "bg-surface-2 text-ink hover:bg-surface-3"
          }`}
        >
          <Icon name="trophy" size={18} />
          Specials
        </Link>
      </nav>
      {!specials && (
      <nav aria-label="Leagues" className="no-scrollbar flex gap-2 overflow-x-auto xl:hidden">
        <Link href={`/sport/${sport}`} className={chip(!leagueId)}>
          All
        </Link>
        {leagues.map((l) => (
          <Link key={l.id} href={`/league/${l.id}`} className={chip(l.id === leagueId)}>
            <Flag cc={l.cc} size={16} />
            {l.name}
            <span className="sr-only">, {l.country}</span>
          </Link>
        ))}
      </nav>
      )}
    </div>
  );
}
