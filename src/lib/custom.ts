/** House matches: created, priced and settled by staff in the back office. */

export const CUSTOM_LEAGUE = "custom";
/** House match ids start with "c-". */
export const isCustomId = (id: string) => id.startsWith("c-");
/** House matches are grouped under league ids "custom-<name>"; "custom" means all of them. */
export const isCustomLeague = (id: string) => id === CUSTOM_LEAGUE || id.startsWith(`${CUSTOM_LEAGUE}-`);
