/**
 * Whot — pure rules engine (no I/O, no randomness of its own), shared by the server game
 * and by the offline fairness simulation. All shuffling comes in as a stream of uniform
 * floats so the whole game is reproducible from the provably-fair seed.
 *
 * Nigerian Whot, one player against the dealer. Deck of 54 cards in five shapes plus the
 * wild "Whot" (20). Special cards: 1 Hold On and 8 Suspension (opponent misses a turn),
 * 2 Pick Two and 5 Pick Three (opponent draws, and may stack the same number back),
 * 14 General Market (opponent draws one), 20 Whot (name the shape to continue). First to
 * empty their hand wins. If the market runs dry and neither can move, the lower hand total
 * wins; an exact tie is a push.
 */

export type Shape = "circle" | "triangle" | "cross" | "square" | "star" | "whot";
export type Side = "player" | "dealer";

export interface Card {
  /** index in the fixed deck, used as the card's id */
  i: number;
  s: Shape;
  n: number;
}

export const SHAPES: Shape[] = ["circle", "triangle", "cross", "square", "star"];

/** Special card numbers. */
export const HOLD_ON = 1;
export const PICK_TWO = 2;
export const PICK_THREE = 5;
export const SUSPEND = 8;
export const GENERAL_MARKET = 14;
export const WHOT = 20;

const COMPOSITION: Record<Shape, number[]> = {
  circle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  triangle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  square: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  star: [1, 2, 3, 4, 5, 7, 8],
  whot: [20, 20, 20, 20, 20],
};

/** The 54-card deck in fixed order; a card's id is its index here. */
export const DECK: Card[] = (() => {
  const out: Card[] = [];
  const order: Shape[] = ["circle", "triangle", "cross", "square", "star", "whot"];
  for (const s of order) for (const n of COMPOSITION[s]) out.push({ i: out.length, s, n });
  return out;
})();

export const HAND_SIZE = 5;
/** Plain cards (no special action), used to pick a clean opening card. */
const isPlain = (n: number) => n !== HOLD_ON && n !== PICK_TWO && n !== PICK_THREE && n !== SUSPEND && n !== GENERAL_MARKET && n !== WHOT;

export interface WhotState {
  hands: { player: number[]; dealer: number[] };
  /** draw pile, front (index 0) is the next card to be drawn */
  draw: number[];
  /** discard pile, last entry is the top card */
  pile: number[];
  /** shape demanded after a Whot, else null */
  call: Shape | null;
  turn: Side;
  /** cards the side to move must pick up, from unanswered 2s / 5s */
  pending: number;
  pendingKind: "" | "two" | "three";
  /** consecutive forced passes (market dry and nothing to play) */
  passes: number;
  starter: Side;
  log: string[];
  done: boolean;
  result: "" | Side | "push";
}

const other = (s: Side): Side => (s === "player" ? "dealer" : "player");
const top = (st: WhotState): Card => DECK[st.pile[st.pile.length - 1]];

/** Can this card be played given the top card, any demanded shape, and any pending penalty? */
export function canPlay(card: Card, st: WhotState): boolean {
  if (st.pending > 0) {
    // owing a penalty: may only answer with the same action number (stacking it onward)
    return st.pendingKind === "two" ? card.n === PICK_TWO : card.n === PICK_THREE;
  }
  if (card.n === WHOT) return true;
  if (st.call) return card.s === st.call;
  const t = top(st);
  return card.s === t.s || card.n === t.n;
}

/** Hand indices (ids) the side to move may legally play. */
export function legalPlays(st: WhotState, who: Side): number[] {
  return st.hands[who].filter((id) => canPlay(DECK[id], st));
}

function draw(st: WhotState, who: Side, k: number): number {
  let got = 0;
  for (let i = 0; i < k && st.draw.length > 0; i++) {
    st.hands[who].push(st.draw.shift() as number);
    got++;
  }
  return got;
}

function finishIfEmpty(st: WhotState, who: Side): boolean {
  if (st.hands[who].length === 0) {
    st.done = true;
    st.result = who;
    return true;
  }
  return false;
}

/** Play a card from the mover's hand. `call` is required (and only used) for a Whot. */
export function applyPlay(st: WhotState, who: Side, cardId: number, call?: Shape): WhotState {
  const hand = st.hands[who];
  const pos = hand.indexOf(cardId);
  if (pos < 0) throw new Error("card not in hand");
  const card = DECK[cardId];
  if (!canPlay(card, st)) throw new Error("illegal play");

  hand.splice(pos, 1);
  st.pile.push(cardId);
  st.passes = 0;
  const opp = other(who);

  if (card.n === WHOT) {
    const shape = call && SHAPES.includes(call) ? call : mostShape(st, who);
    st.call = shape;
    st.log.push(`${who} played Whot, asked for ${shape}`);
    st.turn = opp;
  } else {
    st.call = null;
    if (card.n === PICK_TWO) {
      st.pending = (st.pendingKind === "two" ? st.pending : 0) + 2;
      st.pendingKind = "two";
      st.turn = opp;
      st.log.push(`${who} played Pick Two`);
    } else if (card.n === PICK_THREE) {
      st.pending = (st.pendingKind === "three" ? st.pending : 0) + 3;
      st.pendingKind = "three";
      st.turn = opp;
      st.log.push(`${who} played Pick Three`);
    } else if (card.n === HOLD_ON || card.n === SUSPEND) {
      st.pending = 0;
      st.pendingKind = "";
      st.turn = who; // opponent misses a turn
      st.log.push(`${who} played ${card.n === HOLD_ON ? "Hold On" : "Suspension"}`);
    } else if (card.n === GENERAL_MARKET) {
      st.pending = 0;
      st.pendingKind = "";
      draw(st, opp, 1);
      st.turn = opp;
      st.log.push(`${who} played General Market, ${opp} picked 1`);
    } else {
      st.pending = 0;
      st.pendingKind = "";
      st.turn = opp;
      st.log.push(`${who} played ${card.s} ${card.n}`);
    }
  }
  finishIfEmpty(st, who);
  return st;
}

/** Go to market: settle any pending penalty, else pick a single card; then pass the turn. */
export function applyDraw(st: WhotState, who: Side): WhotState {
  const opp = other(who);
  if (st.pending > 0) {
    const got = draw(st, who, st.pending);
    st.log.push(`${who} picked ${got} (penalty)`);
    st.pending = 0;
    st.pendingKind = "";
    st.passes = got > 0 ? 0 : st.passes + 1;
    st.turn = opp;
    return st;
  }
  const got = draw(st, who, 1);
  if (got > 0) {
    st.log.push(`${who} went to market`);
    st.passes = 0;
  } else {
    st.log.push(`${who} could not move`);
    st.passes += 1;
  }
  st.turn = opp;
  if (st.passes >= 2) endByCount(st);
  return st;
}

/** Market dry and nobody can move: lower hand total wins, equal totals push. */
function endByCount(st: WhotState) {
  const sum = (ids: number[]) => ids.reduce((a, id) => a + DECK[id].n, 0);
  const p = sum(st.hands.player);
  const d = sum(st.hands.dealer);
  st.done = true;
  st.result = p < d ? "player" : d < p ? "dealer" : "push";
  st.log.push(`Market dry — ${st.result === "push" ? "tie" : st.result + " wins"} on count`);
}

/** The shape the side holds most of (ignoring Whots), for choosing a call. */
function mostShape(st: WhotState, who: Side): Shape {
  const counts: Record<string, number> = {};
  for (const id of st.hands[who]) {
    const c = DECK[id];
    if (c.n !== WHOT) counts[c.s] = (counts[c.s] ?? 0) + 1;
  }
  let best: Shape = SHAPES[0];
  let bestN = -1;
  for (const s of SHAPES) {
    if ((counts[s] ?? 0) > bestN) {
      bestN = counts[s] ?? 0;
      best = s;
    }
  }
  return best;
}

export type Move = { type: "play"; card: number; call?: Shape } | { type: "draw" };

/**
 * A deterministic strategy, used for the dealer and — because it is the same on both sides —
 * as the reference for the fair 50/50 baseline. Shed cards; pressure the opponent; keep the
 * Whot as an escape; break ties by card id so play is fully reproducible.
 */
export function choose(st: WhotState, who: Side): Move {
  const legal = legalPlays(st, who).slice().sort((a, b) => a - b);
  if (legal.length === 0) return { type: "draw" };

  // winning move first: a card that empties the hand
  if (st.hands[who].length === 1) return play(legal[0]);

  const score = (id: number): number => {
    const n = DECK[id].n;
    if (n === HOLD_ON || n === SUSPEND) return 100; // extra turn — chain it
    if (n === PICK_TWO || n === PICK_THREE) return 90; // make them pick
    if (n === GENERAL_MARKET) return 80;
    if (n === WHOT) return -10; // keep the wild for when stuck
    return 20 + n; // otherwise shed the biggest plain card
  };
  let bestId = legal[0];
  let bestScore = -Infinity;
  for (const id of legal) {
    const s = score(id);
    if (s > bestScore) {
      bestScore = s;
      bestId = id;
    }
  }
  return play(bestId);

  function play(id: number): Move {
    return DECK[id].n === WHOT ? { type: "play", card: id, call: mostShape(st, who) } : { type: "play", card: id };
  }
}

/** Apply one move for a side (used by the dealer and the simulation). */
export function applyMove(st: WhotState, who: Side, move: Move): WhotState {
  return move.type === "draw" ? applyDraw(st, who) : applyPlay(st, who, move.card, move.call);
}

/** Run the dealer until it is the player's turn again or the game ends. */
export function runDealer(st: WhotState, guard = 500): WhotState {
  let steps = 0;
  while (!st.done && st.turn === "dealer" && steps++ < guard) {
    applyMove(st, "dealer", choose(st, "dealer"));
  }
  return st;
}

/** Fisher–Yates shuffle of deck ids using a stream of uniform floats. */
export function shuffle(floats: () => number): number[] {
  const order = DECK.map((c) => c.i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(floats() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Deal a fresh game from a float stream. The last float picks who starts (50/50). */
export function deal(floats: () => number): WhotState {
  const order = shuffle(floats);
  const player = order.slice(0, HAND_SIZE);
  const dealer = order.slice(HAND_SIZE, HAND_SIZE * 2);
  const rest = order.slice(HAND_SIZE * 2);
  // opening card: first plain card, so no special fires on the empty table
  let openPos = rest.findIndex((id) => isPlain(DECK[id].n));
  if (openPos < 0) openPos = 0;
  const openId = rest.splice(openPos, 1)[0];
  const starter: Side = floats() < 0.5 ? "player" : "dealer";
  const st: WhotState = {
    hands: { player, dealer },
    draw: rest,
    pile: [openId],
    call: null,
    turn: starter,
    pending: 0,
    pendingKind: "",
    passes: 0,
    starter,
    log: [`Game on — ${starter} to start`],
    done: false,
    result: "",
  };
  if (starter === "dealer") runDealer(st);
  return st;
}

/** Card objects for a list of ids, for the client. */
export const cards = (ids: number[]): Card[] => ids.map((id) => DECK[id]);
