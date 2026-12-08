import Link from "next/link";
import { SPORTS, SPORT_ORDER, visibleLeagues } from "@/lib/catalog";
import type { SportId } from "@/lib/types";
import { Flag } from "./Art";
import Icon, { type IconName } from "./Icon";

/** Sport switcher plus league chips. Gives phones the navigation the desktop sidebar provides. */
export default function SportTabs({ sport, leagueId }: { sport: SportId; leagueId?: string }) {
  const leagues = visibleLeagues(Boolean(process.env.ODDS_API_KEY)).filter((l) => l.sport === sport);
  const chip = (active: boolean) =>
    `flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors ${
      active ? "border-volt text-volt" : "border-line text-muted hover:text-ink"
    }`;
  return (
    <div className="mb-5 space-y-3">
      <nav aria-label="Sports" className="no-scrollbar flex gap-2 overflow-x-auto">
        {SPORT_ORDER.map((id) => {
          const active = id === sport;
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
      </nav>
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
    </div>
  );
}
