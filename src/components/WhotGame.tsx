"use client";

import { useEffect, useState } from "react";
import { money } from "@/lib/format";
import { actions, post, useStore } from "@/lib/store";

type Shape = "circle" | "triangle" | "cross" | "square" | "star" | "whot";
interface Card {
  i: number;
  s: Shape;
  n: number;
}
interface Settings {
  enabled: boolean;
  houseEdgePct: number;
  minBet: number;
  maxBet: number;
}
interface Game {
  gameId: string;
  status: "playing" | "won" | "lost" | "push";
  stake: number;
  payout: number;
  multiplier: number;
  you: Card[];
  dealerCount: number;
  top: Card;
  call: Shape | null;
  pending: number;
  pendingKind: string;
  turn: "player" | "dealer";
  drawCount: number;
  legal: number[];
  canDraw: boolean;
  log: string[];
  account?: unknown;
}

const SHAPE_SYMBOL: Record<Shape, string> = {
  circle: "●",
  triangle: "▲",
  cross: "✚",
  square: "■",
  star: "★",
  whot: "✦",
};
const SHAPE_COLOR: Record<Shape, string> = {
  circle: "text-rose-400",
  triangle: "text-sky-400",
  cross: "text-emerald-400",
  square: "text-violet-400",
  star: "text-amber-400",
  whot: "text-volt",
};
const SHAPE_LABEL: Record<Shape, string> = {
  circle: "Circle",
  triangle: "Triangle",
  cross: "Cross",
  square: "Square",
  star: "Star",
  whot: "Whot",
};
const CHOOSABLE: Shape[] = ["circle", "triangle", "cross", "square", "star"];

const card = "rounded-xl border border-line bg-surface p-4";
const btn = "h-11 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";
const chip = "h-9 rounded-md border border-line px-3 text-sm font-semibold text-ink hover:border-muted disabled:opacity-40";
const field = "h-11 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink";

/** A single Whot card face. */
function CardFace({ c, size = "md", dim = false }: { c: Card; size?: "sm" | "md"; dim?: boolean }) {
  const big = size === "md";
  return (
    <div
      className={`relative flex flex-col items-center justify-center rounded-lg border bg-bg ${
        dim ? "border-line opacity-40" : "border-muted"
      } ${big ? "h-20 w-14" : "h-14 w-10"}`}
    >
      <span className={`absolute left-1 top-0.5 ${big ? "text-xs" : "text-[10px]"} font-bold tabular-nums ${SHAPE_COLOR[c.s]}`}>
        {c.n === 20 ? "20" : c.n}
      </span>
      <span className={`${SHAPE_COLOR[c.s]} ${big ? "text-2xl" : "text-lg"} leading-none`}>{SHAPE_SYMBOL[c.s]}</span>
      {c.s === "whot" && <span className="mt-0.5 text-[8px] font-bold text-volt">WHOT</span>}
    </div>
  );
}

/** A face-down card (the dealer's hand and the market pile). */
function CardBack({ size = "md" }: { size?: "sm" | "md" }) {
  const big = size === "md";
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-line bg-gradient-to-br from-surface-2 to-surface ${
        big ? "h-20 w-14" : "h-14 w-10"
      }`}
    >
      <span className="font-display text-xs font-bold text-muted">ES</span>
    </div>
  );
}

export default function WhotGame({ disabled, onError }: { disabled: boolean; onError: (s: string | null) => void }) {
  const session = useStore((s) => s.session);
  const balance = useStore((s) => s.balance);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [stake, setStake] = useState("5");
  const [busy, setBusy] = useState(false);
  const [chooseFor, setChooseFor] = useState<number | null>(null);

  useEffect(() => {
    if (session !== "user") return;
    let off = false;
    fetch("/api/casino/whot", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (off || !d) return;
        setSettings(d.settings);
        setGame(d.game);
        if (d.settings?.minBet) setStake(String(d.settings.minBet > 5 ? d.settings.minBet : 5));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [session]);

  function applyResult(g: Game) {
    setGame(g);
    setChooseFor(null);
    if (g.account) actions.applyAccount(g.account as Parameters<typeof actions.applyAccount>[0]);
    if (g.status === "won") actions.toast(`You won ${money(g.payout)}!`, "success");
    else if (g.status === "lost") actions.toast("Dealer wins this one.", "info");
    else if (g.status === "push") actions.toast(`Tie — stake of ${money(g.stake)} returned.`, "info");
  }

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    onError(null);
    const { ok, data } = await post("/api/casino/whot", body);
    if (!ok || !data.game) onError((data.error as string) ?? "Could not play that move.");
    else applyResult(data.game as Game);
    setBusy(false);
  }

  const value = Math.max(0, Number(stake) || 0);

  if (!settings) return <div className={`${card} skeleton h-64`} />;
  const closed = disabled || !settings.enabled;

  // ---- start screen ----
  if (!game || game.status !== "playing") {
    const over = game && game.status !== "playing";
    return (
      <div className={card}>
        {over && (
          <div
            className={`mb-4 rounded-lg p-4 text-center ${
              game.status === "won" ? "bg-up/10 text-up" : game.status === "push" ? "bg-surface-2 text-ink" : "bg-down/10 text-down"
            }`}
          >
            <p className="font-display text-xl font-bold">
              {game.status === "won" ? `You won ${money(game.payout)}` : game.status === "push" ? "Tie — stake returned" : "Dealer wins"}
            </p>
            <p className="mt-1 text-xs text-muted">Previous game · stake {money(game.stake)}</p>
          </div>
        )}
        <h2 className="font-display text-lg font-bold">Whot vs the dealer</h2>
        <p className="mt-1 text-sm text-muted">
          You and the dealer each get 5 cards. Match the top card by shape or number, or play a Whot (✦) and name a shape.
          Special cards: 1 Hold On, 2 Pick Two, 5 Pick Three, 8 Suspension, 14 General Market. First to empty their hand wins.
        </p>
        <div className="mt-4">
          <label className="text-xs font-medium text-muted">Stake</label>
          <div className="mt-1 flex gap-2">
            <input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className={field} />
            {[1, 5, 25, 100]
              .filter((q) => q >= settings.minBet && q <= settings.maxBet)
              .map((q) => (
                <button key={q} type="button" onClick={() => setStake(String(q))} className={chip}>
                  {money(q)}
                </button>
              ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>
            Win pays <b className="text-ink">{(Math.round(2 * (1 - settings.houseEdgePct / 100) * 100) / 100).toFixed(2)}×</b>
          </span>
          <span>
            To win <b className="text-ink">{money(Math.floor(value * (2 * (1 - settings.houseEdgePct / 100)) * 100) / 100)}</b>
          </span>
        </div>
        <button
          onClick={() => send({ action: "start", stake: value })}
          disabled={busy || closed || value < settings.minBet || value > balance}
          className={`${btn} mt-3 w-full`}
        >
          {busy ? "Dealing…" : over ? `Play again · ${money(value)}` : `Deal · ${money(value)}`}
        </button>
        {closed && <p className="mt-2 text-center text-xs text-down">Whot is closed right now. Please check back later.</p>}
        {!closed && value > balance && <p className="mt-2 text-center text-xs text-down">Not enough balance — add funds in your wallet.</p>}
      </div>
    );
  }

  // ---- live game ----
  const legal = new Set(game.legal);
  const yourTurn = game.turn === "player";
  const mustAnswer = game.pending > 0;

  return (
    <div className={card}>
      {/* dealer */}
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Dealer · {game.dealerCount} cards</span>
        <span className="text-xs text-muted">Market: {game.drawCount}</span>
      </div>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: Math.min(game.dealerCount, 12) }).map((_, i) => (
          <CardBack key={i} size="sm" />
        ))}
      </div>

      {/* table */}
      <div className="my-4 flex items-center justify-center gap-6 rounded-lg bg-bg py-5">
        <div className="text-center">
          <CardFace c={game.top} />
          <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">Top card</p>
        </div>
        {game.call && (
          <div className="text-center">
            <div className={`flex h-20 w-14 items-center justify-center rounded-lg border border-dashed border-muted text-3xl ${SHAPE_COLOR[game.call]}`}>
              {SHAPE_SYMBOL[game.call]}
            </div>
            <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">Called</p>
          </div>
        )}
      </div>

      {/* status line */}
      <p className="mb-2 text-center text-sm font-semibold">
        {mustAnswer ? (
          <span className="text-down">You owe {game.pending} — play a {game.pendingKind === "two" ? "2" : "5"} or pick up</span>
        ) : yourTurn ? (
          <span className="text-volt">Your turn</span>
        ) : (
          <span className="text-muted">Dealer playing…</span>
        )}
      </p>

      {/* your hand */}
      <div className="flex flex-wrap justify-center gap-1.5">
        {game.you.map((c) => {
          const playable = yourTurn && legal.has(c.i) && !busy;
          return (
            <button
              key={c.i}
              type="button"
              disabled={!playable}
              onClick={() => (c.s === "whot" ? setChooseFor(c.i) : send({ action: "play", gameId: game.gameId, card: c.i }))}
              className={`transition-transform ${playable ? "hover:-translate-y-1 cursor-pointer" : "cursor-not-allowed"}`}
              aria-label={`${SHAPE_LABEL[c.s]} ${c.n}`}
            >
              <CardFace c={c} dim={yourTurn && !legal.has(c.i)} />
            </button>
          );
        })}
      </div>

      {/* actions */}
      <div className="mt-4 flex items-center justify-center gap-2">
        <button onClick={() => send({ action: "draw", gameId: game.gameId })} disabled={!yourTurn || busy} className={btn}>
          {mustAnswer ? `Pick ${game.pending}` : "Go to market"}
        </button>
        <button onClick={() => send({ action: "resign", gameId: game.gameId })} disabled={busy} className={chip}>
          Resign
        </button>
      </div>

      {/* whot shape chooser */}
      {chooseFor !== null && (
        <div className="mt-4 rounded-lg border border-volt/40 bg-surface-2 p-3">
          <p className="mb-2 text-center text-sm font-semibold">Whot! Choose the shape to ask for</p>
          <div className="flex justify-center gap-2">
            {CHOOSABLE.map((sh) => (
              <button
                key={sh}
                type="button"
                onClick={() => send({ action: "play", gameId: game.gameId, card: chooseFor, call: sh })}
                disabled={busy}
                className={`flex h-12 w-12 flex-col items-center justify-center rounded-md border border-line hover:border-muted ${SHAPE_COLOR[sh]}`}
                aria-label={SHAPE_LABEL[sh]}
              >
                <span className="text-xl leading-none">{SHAPE_SYMBOL[sh]}</span>
              </button>
            ))}
            <button type="button" onClick={() => setChooseFor(null)} className={chip}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* log */}
      {game.log.length > 0 && (
        <ul className="mt-4 space-y-0.5 text-center text-[11px] text-muted">
          {game.log.slice(-3).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
