export type SportId = "football" | "basketball" | "boxing" | "mma";
export type EventStatus = "upcoming" | "live" | "finished";
export type SelectionResult = "pending" | "won" | "lost" | "void";

export interface Selection {
  id: string;
  label: string;
  /** null when the selection is suspended and cannot be bet on */
  odds: number | null;
}

export interface Market {
  id: string;
  name: string;
  group: "main" | "goals" | "handicap" | "other";
  selections: Selection[];
  suspended: boolean;
}

export interface SportEvent {
  id: string;
  sport: SportId;
  leagueId: string;
  leagueName: string;
  country: string;
  home: string;
  away: string;
  startTime: number;
  status: EventStatus;
  /** e.g. "67'", "HT", "Q3 5'", "FT" — null before kickoff */
  clock: string | null;
  score: [number, number] | null;
  markets: Market[];
  marketCount: number;
}

/** A selection as stored in the bet slip or on a placed bet. */
export interface SlipSelection {
  key: string; // eventId|marketId|selectionId
  eventId: string;
  marketId: string;
  selectionId: string;
  home: string;
  away: string;
  leagueName: string;
  marketName: string;
  selectionLabel: string;
  startTime: number;
  odds: number | null;
  live?: boolean;
  result?: SelectionResult;
  finalScore?: [number, number] | null;
}

export interface Bet {
  id: string;
  placedAt: number;
  stake: number;
  totalOdds: number;
  bonusPct: number;
  potentialWin: number;
  selections: SlipSelection[];
  /** cashout: the customer settled the bet early for an agreed amount. */
  status: "open" | "won" | "lost" | "void" | "cashout";
  payout: number;
  settledAt?: number;
  /** Staked from the free bet balance: a win pays the winnings only, and potentialWin excludes the stake. */
  freebet?: boolean;
}

export interface Transaction {
  id: string;
  at: number;
  type: "deposit" | "stake" | "payout" | "refund" | "withdrawal" | "adjustment" | "bonus";
  /** Which balance moved. Absent means cash. */
  wallet?: "cash" | "freebet";
  amount: number; // signed
  note: string;
}

export interface SelectionState {
  odds: number | null;
  eventStatus: EventStatus;
  result: SelectionResult;
  score: [number, number] | null;
  clock: string | null;
  info: {
    home: string;
    away: string;
    leagueName: string;
    marketName: string;
    selectionLabel: string;
    startTime: number;
  };
}

export interface User {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  emailVerified: boolean;
}

/** A signed-in user's server-side state. */
export interface Account {
  user: User;
  /** off: demo credits only. test: Flutterwave sandbox. live: real money. */
  paymentsMode: "off" | "test" | "live";
  /** False when no mail service is configured: verification and password reset are unavailable. */
  emailOn: boolean;
  /** True for back-office staff (phone listed in ADMIN_PHONES). */
  isAdmin: boolean;
  balance: number;
  /** Free bet balance: can be staked, cannot be withdrawn. */
  freebet: number;
  /** This customer's referral code, and how many people joined with it and earned them a reward. */
  refCode: string;
  referrals: { joined: number; rewarded: number };
  bets: Bet[];
  txns: Transaction[];
}
