/** All amounts are US dollars. */
export const LIMITS = {
  minStake: 1,
  maxStake: 5_000,
  maxSelections: 40,
  maxPayout: 500_000,
  startingBalance: 100,
};

const usd = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (n: number) => `$${usd.format(n)}`;
export const oddsText = (n: number | null) => (n === null ? "—" : n.toFixed(2));

/** Accumulator bonus on winnings, by number of selections priced 1.20 or higher. */
export function bonusPct(qualifying: number): number {
  if (qualifying < 4) return 0;
  const table = [3, 5, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  return table[Math.min(qualifying - 4, table.length - 1)];
}

export function kickoff(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const dayDiff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  );
  const time = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (dayDiff === 0) return `Today ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

export const dateTime = (ts: number) =>
  new Date(ts).toLocaleString("en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/** Booking codes carry the selections themselves, so they work without a database. */
export function encodeBooking(keys: string[]): string {
  return btoa(keys.join(";")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeBooking(code: string): string[] {
  try {
    const raw = atob(code.trim().replace(/-/g, "+").replace(/_/g, "/"));
    return raw.split(";").filter((k) => k.split("|").length === 3);
  } catch {
    return [];
  }
}

/**
 * Promotions. Rewards are paid as free bets: a balance that can be staked but not
 * withdrawn. A winning free bet pays the winnings to the cash balance, not the stake.
 */
export const PROMO = {
  /** Welcome bonus: this percentage of the first deposit, up to welcomeMax dollars. */
  welcomePct: 100,
  welcomeMax: 100,
  /** A free bet needs at least these total odds. */
  freebetMinOdds: 3,
  /** Paid when a referred customer makes a first deposit of at least referralMinDeposit. */
  referrerReward: 10,
  refereeReward: 5,
  referralMinDeposit: 10,
  /** Most referrals one customer is rewarded for. */
  referralCap: 50,
  /**
   * One-cut insurance: a cash accumulator with at least this many selections that loses by
   * exactly one, with every other selection winning, gets its stake back as a free bet,
   * up to insuranceMax dollars.
   */
  insuranceMinSelections: 5,
  insuranceMax: 50,
} as const;
