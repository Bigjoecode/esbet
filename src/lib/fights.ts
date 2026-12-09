/**
 * Boxing and MMA results. A bout's "score" is the rounds credited to each fighter: a stoppage
 * in round R is [R, 0] or [0, R]; a points decision shares the scheduled rounds.
 */
export const isFightId = (eventId: string) => /^(box|ufc)-/.test(eventId);

export function fightResult([h, a]: [number, number], home: string, away: string): string {
  if (h === a) return "Draw on points";
  const winner = h > a ? home : away;
  return Math.min(h, a) === 0 ? `${winner} won by stoppage in round ${Math.max(h, a)}` : `${winner} won on points`;
}
