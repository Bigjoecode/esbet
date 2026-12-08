/** Virtual football: constants shared by the server engine and the Virtuals page. */

export const VIRTUAL_LEAGUE = "virtual";
export const isVirtualId = (id: string) => id.startsWith("v-");

/** A new round kicks off this often. */
export const VIRTUAL_CYCLE_MS = 180_000;
/** Real seconds per half and for half time: a match takes about 70 seconds. */
export const VIRTUAL_HALF_SECONDS = 30;
export const VIRTUAL_BREAK_SECONDS = 8;
export const VIRTUAL_MATCH_MS = (2 * VIRTUAL_HALF_SECONDS + VIRTUAL_BREAK_SECONDS) * 1000;
/** Rounds open for betting ahead of time. */
export const VIRTUAL_ROUNDS_AHEAD = 5;

/** Invented clubs, strongest first. */
export const VIRTUAL_TEAMS = [
  "Lagos Lions",
  "Abuja Comets",
  "Delta Sharks",
  "Kano Falcons",
  "Ibadan Rovers",
  "Benin Royals",
  "Calabar Mariners",
  "Jos Highlanders",
  "Enugu Miners",
  "Kaduna Chargers",
  "Owerri Arrows",
  "Uyo Sunbirds",
];
