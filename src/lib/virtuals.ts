/** Virtual sports: constants shared by the server engine and the Virtuals page. */
import type { SportId } from "./types";

/** A market tab shown on the Virtuals page, matched on a market's id prefix. */
export interface VirtualMarketTab {
  type: string;
  name: string;
}

/** One non-stop virtual competition: a league of invented teams that plays around the clock. */
export interface VirtualSport {
  /** league id used in URLs and the events filter */
  league: string;
  /** event-id prefix, so "v" gives ids like v-1234-0 */
  prefix: string;
  sport: SportId;
  name: string;
  tagline: string;
  blurb: string;
  /** expected goals per team (poisson) or total points (normal) */
  base: number;
  /** a new round kicks off this often */
  cycleMs: number;
  /** real seconds each playing period lasts */
  periodSeconds: number;
  /** real seconds each break between periods lasts */
  breakSeconds: number;
  /** rounds open for betting ahead of time */
  roundsAhead: number;
  /** invented teams, strongest first */
  teams: string[];
  /** market tabs offered on the Virtuals page */
  markets: VirtualMarketTab[];
}

/** Every virtual competition kicks off a fresh round this often. */
export const VIRTUAL_CYCLE_MS = 180_000;
export const VIRTUAL_ROUNDS_AHEAD = 5;

export const VIRTUAL_SPORTS: VirtualSport[] = [
  {
    league: "virtual",
    prefix: "v",
    sport: "football",
    name: "Virtual League",
    tagline: "Non-stop football",
    blurb:
      "Computer-generated matches between invented teams. A new round kicks off every 3 minutes, day and night, and each match is over in about a minute. Betting closes at kick-off.",
    base: 1.35,
    cycleMs: VIRTUAL_CYCLE_MS,
    periodSeconds: 30,
    breakSeconds: 8,
    roundsAhead: VIRTUAL_ROUNDS_AHEAD,
    teams: [
      "Brooklyn Lions",
      "Austin Comets",
      "Tampa Sharks",
      "Denver Falcons",
      "Chicago Rovers",
      "Boston Royals",
      "Seattle Harbor",
      "Portland Highlanders",
      "Dallas Wranglers",
      "Atlanta Arrows",
      "Phoenix Sunbirds",
      "Nashville Strings",
    ],
    markets: [
      { type: "1x2", name: "1X2" },
      { type: "ou", name: "Over/Under" },
      { type: "btts", name: "GG/NG" },
      { type: "dc", name: "Double Chance" },
    ],
  },
  {
    league: "virtual-basket",
    prefix: "vb",
    sport: "basketball",
    name: "Virtual Hoops",
    tagline: "Non-stop basketball",
    blurb:
      "Computer-generated basketball between invented teams. A new game tips off every 3 minutes, around the clock, and each game is over in about a minute. Betting closes at tip-off.",
    base: 220,
    cycleMs: VIRTUAL_CYCLE_MS,
    periodSeconds: 14,
    breakSeconds: 4,
    roundsAhead: VIRTUAL_ROUNDS_AHEAD,
    teams: [
      "Vegas Voltage",
      "Miami Mambas",
      "Harlem Heat",
      "Oakland Thunderbirds",
      "Memphis Grizzlies FC",
      "Detroit Pistons United",
      "Kansas Cyclones",
      "Orlando Comets",
      "San Diego Surf",
      "Baltimore Blaze",
      "Tucson Timber",
      "Reno Rapids",
    ],
    markets: [
      { type: "ml", name: "Winner" },
      { type: "hcp", name: "Handicap" },
      { type: "tot", name: "Total Points" },
    ],
  },
];

/** The competition shown first on the Virtuals page. */
export const DEFAULT_VIRTUAL = VIRTUAL_SPORTS[0];

/** Back-compat: the original virtual football league id. */
export const VIRTUAL_LEAGUE = DEFAULT_VIRTUAL.league;

export const virtualByLeague = (league: string): VirtualSport | undefined =>
  VIRTUAL_SPORTS.find((v) => v.league === league);

export const virtualByEventId = (id: string): VirtualSport | undefined =>
  VIRTUAL_SPORTS.find((v) => id.startsWith(`${v.prefix}-`));

/** Is this a virtual league id (any virtual sport)? */
export const isVirtualLeague = (league: string): boolean => VIRTUAL_SPORTS.some((v) => v.league === league);

/** Is this a virtual event id (any virtual sport)? */
export const isVirtualId = (id: string): boolean => virtualByEventId(id) !== undefined;
