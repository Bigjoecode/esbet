"use client";

import { useEffect, useState } from "react";
import { money } from "@/lib/format";
import { actions, post, useStore } from "@/lib/store";
import Icon from "./Icon";
import WhotGame from "./WhotGame";

interface Settings {
  enabled: boolean;
  houseEdgePct: number;
  minBet: number;
  maxBet: number;
}
interface Fairness {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}
interface PlayResult {
  game: "dice" | "limbo";
  win: boolean;
  multiplier: number;
  stake: number;
  payout: number;
  roll: number;
  target: number;
  nonce: number;
  serverSeedHash: string;
  account: unknown;
}

const card = "rounded-xl border border-line bg-surface p-4";
const btn = "h-11 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";
const chip = "h-9 rounded-md border border-line px-3 text-sm font-semibold text-ink hover:border-muted";
const field = "h-11 w-full rounded-md border border-line bg-bg px-3 text-sm text-ink";

export default function CasinoView() {
  const session = useStore((s) => s.session);
  const balance = useStore((s) => s.balance);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [fair, setFair] = useState<Fairness | null>(null);
  const [game, setGame] = useState<"dice" | "limbo" | "whot">("dice");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session !== "user") return;
    let off = false;
    fetch("/api/casino/state", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (off || !d) return;
        setSettings(d.settings);
        setFair(d.fairness);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [session]);

  if (session === "loading") return <div className="mx-auto max-w-3xl px-3 py-6"><div className="skeleton h-72 rounded-xl" /></div>;

  if (session !== "user") {
    return (
      <div className="mx-auto max-w-3xl px-3 py-10 text-center">
        <h1 className="font-display text-2xl font-bold">ESBet Casino</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">Provably-fair games: Dice, Limbo and Whot vs the dealer. Log in to play with your balance.</p>
        <button onClick={() => actions.openAuth("login")} className={`${btn} mt-5`}>Log in to play</button>
      </div>
    );
  }

  const disabled = settings ? !settings.enabled : false;

  return (
    <div className="mx-auto max-w-3xl px-3 py-5 pb-24">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Casino</h1>
        <span className="text-sm text-muted">Balance <b className="text-ink">{money(balance)}</b></span>
      </div>

      {disabled && <p className={`${card} mb-4 text-sm text-down`}>The casino is closed right now. Please check back later.</p>}

      <div className="mb-4 inline-flex rounded-lg border border-line bg-surface p-1">
        {(["dice", "limbo", "whot"] as const).map((g) => (
          <button
            key={g}
            onClick={() => (setGame(g), setError(null))}
            className={`h-9 rounded-md px-4 text-sm font-semibold ${game === g ? "bg-volt text-bg" : "text-muted hover:text-ink"}`}
          >
            {g === "limbo" ? "Limbo" : g === "whot" ? "Whot" : "Dice"}
          </button>
        ))}
      </div>

      {error && <p className="mb-3 rounded-md border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{error}</p>}

      {settings &&
        (game === "dice" ? (
          <DiceGame settings={settings} disabled={disabled} balance={balance} onError={setError} onFair={setFair} />
        ) : game === "limbo" ? (
          <LimboGame settings={settings} disabled={disabled} balance={balance} onError={setError} onFair={setFair} />
        ) : (
          <WhotGame disabled={disabled} onError={setError} />
        ))}

      <FairnessPanel fair={fair} onRotate={setFair} />
    </div>
  );
}

/** Stake input shared by the games. */
function useStake(settings: Settings, balance: number) {
  const [stake, setStake] = useState(String(settings.minBet));
  const value = Math.max(0, Number(stake) || 0);
  const quick = [1, 5, 25, 100].filter((q) => q >= settings.minBet && q <= settings.maxBet);
  const controls = (
    <div>
      <label className="text-xs font-medium text-muted">Bet amount</label>
      <div className="mt-1 flex gap-2">
        <input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className={field} />
        <button type="button" onClick={() => setStake(String(Math.max(settings.minBet, Math.floor(value / 2))))} className={chip}>½</button>
        <button type="button" onClick={() => setStake(String(Math.min(settings.maxBet, Math.floor(Math.min(balance, value * 2) || settings.minBet))))} className={chip}>2×</button>
        <button type="button" onClick={() => setStake(String(Math.min(settings.maxBet, Math.floor(balance) || settings.minBet)))} className={chip}>Max</button>
      </div>
      <div className="mt-2 flex gap-2">
        {quick.map((q) => (
          <button key={q} type="button" onClick={() => setStake(String(q))} className={`${chip} flex-1`}>{money(q)}</button>
        ))}
      </div>
    </div>
  );
  return { value, controls, setStake };
}

async function sendPlay(game: "dice" | "limbo", stake: number, params: Record<string, unknown>) {
  const { ok, data } = await post("/api/casino/play", { game, stake, params });
  return { ok, data } as { ok: boolean; data: { result?: PlayResult; error?: string } };
}

function DiceGame({ settings, disabled, balance, onError, onFair }: GameProps) {
  const { value, controls } = useStake(settings, balance);
  const [target, setTarget] = useState(50);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<PlayResult | null>(null);

  const chance = over ? 100 - target : target;
  const payoutX = chance > 0 ? Math.round(((100 - settings.houseEdgePct) / chance) * 100) / 100 : 0;

  async function play() {
    setBusy(true);
    onError(null);
    const { ok, data } = await sendPlay("dice", value, { target, over });
    if (!ok || !data.result) onError(data.error ?? "Could not place the bet.");
    else {
      setLast(data.result);
      onFair((f) => (f ? { ...f, nonce: data.result!.nonce + 1 } : f));
      if (data.result.account) actions.applyAccount(data.result.account as Parameters<typeof actions.applyAccount>[0]);
      actions.toast(data.result.win ? `Rolled ${data.result.roll} — won ${money(data.result.payout)}!` : `Rolled ${data.result.roll} — no win`, data.result.win ? "success" : "info");
    }
    setBusy(false);
  }

  return (
    <div className={card}>
      <div className="mb-4 flex h-24 items-center justify-center rounded-lg bg-bg">
        <span className={`font-display text-5xl font-bold tabular-nums ${last ? (last.win ? "text-up" : "text-down") : "text-ink"}`}>
          {last ? last.roll.toFixed(2) : "00.00"}
        </span>
      </div>
      <div className="mb-4">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>Roll {over ? "over" : "under"} <b className="text-ink">{target}</b></span>
          <span>Win chance {chance}%</span>
        </div>
        <input type="range" min={2} max={98} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-full accent-[#c8f53c]" />
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => setOver(false)} className={`h-8 flex-1 rounded-md text-xs font-semibold ${!over ? "bg-volt text-bg" : "border border-line text-muted"}`}>Under {target}</button>
          <button type="button" onClick={() => setOver(true)} className={`h-8 flex-1 rounded-md text-xs font-semibold ${over ? "bg-volt text-bg" : "border border-line text-muted"}`}>Over {target}</button>
        </div>
      </div>
      {controls}
      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <span>Payout <b className="text-ink">{payoutX.toFixed(2)}×</b></span>
        <span>To win <b className="text-ink">{money(Math.floor(value * payoutX * 100) / 100)}</b></span>
      </div>
      <button onClick={play} disabled={busy || disabled || value < settings.minBet} className={`${btn} mt-3 w-full`}>
        {busy ? "Rolling…" : `Roll dice · ${money(value)}`}
      </button>
    </div>
  );
}

function LimboGame({ settings, disabled, balance, onError, onFair }: GameProps) {
  const { value, controls } = useStake(settings, balance);
  const [target, setTarget] = useState("2.00");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<PlayResult | null>(null);
  const t = Math.max(1.01, Number(target) || 1.01);

  async function play() {
    setBusy(true);
    onError(null);
    const { ok, data } = await sendPlay("limbo", value, { target: t });
    if (!ok || !data.result) onError(data.error ?? "Could not place the bet.");
    else {
      setLast(data.result);
      onFair((f) => (f ? { ...f, nonce: data.result!.nonce + 1 } : f));
      if (data.result.account) actions.applyAccount(data.result.account as Parameters<typeof actions.applyAccount>[0]);
      actions.toast(data.result.win ? `Crashed at ${data.result.roll.toFixed(2)}× — won ${money(data.result.payout)}!` : `Crashed at ${data.result.roll.toFixed(2)}×`, data.result.win ? "success" : "info");
    }
    setBusy(false);
  }

  return (
    <div className={card}>
      <div className="mb-4 flex h-24 items-center justify-center rounded-lg bg-bg">
        <span className={`font-display text-5xl font-bold tabular-nums ${last ? (last.win ? "text-up" : "text-down") : "text-ink"}`}>
          {last ? `${last.roll.toFixed(2)}×` : "1.00×"}
        </span>
      </div>
      <label className="text-xs font-medium text-muted">Target multiplier (win if it crashes at or above)</label>
      <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className={`${field} mt-1`} />
      <div className="mt-3">{controls}</div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <span>Win chance <b className="text-ink">{(((100 - settings.houseEdgePct) / t)).toFixed(1)}%</b></span>
        <span>To win <b className="text-ink">{money(Math.floor(value * t * 100) / 100)}</b></span>
      </div>
      <button onClick={play} disabled={busy || disabled || value < settings.minBet} className={`${btn} mt-3 w-full`}>
        {busy ? "Playing…" : `Play · ${money(value)}`}
      </button>
    </div>
  );
}

function FairnessPanel({ fair, onRotate }: { fair: Fairness | null; onRotate: (f: Fairness) => void }) {
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!fair) return null;

  async function rotate() {
    setBusy(true);
    const { ok, data } = await post("/api/casino/rotate", { clientSeed: fair!.clientSeed });
    if (ok && data.result) {
      setRevealed(data.result.oldServerSeed);
      onRotate({ serverSeedHash: data.result.serverSeedHash, clientSeed: fair!.clientSeed, nonce: 0 });
      actions.toast("Seed rotated. The old seed is revealed so you can verify past bets.", "success");
    }
    setBusy(false);
  }

  return (
    <section className={`${card} mt-4`}>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-sm font-semibold">
        <span className="flex items-center gap-2"><Icon name="shield" size={16} /> Provably fair</span>
        <span className="text-muted">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2 text-xs text-muted">
          <p>Every result comes from your server seed (shown here only as a hash), your client seed and a bet counter. Rotate the seed to reveal it and check past results.</p>
          <p className="break-all">Server seed hash: <span className="text-ink">{fair.serverSeedHash}</span></p>
          <p className="break-all">Client seed: <span className="text-ink">{fair.clientSeed || "(none)"}</span></p>
          <p>Next bet number: <span className="text-ink">{fair.nonce}</span></p>
          {revealed && <p className="break-all rounded-md border border-line bg-bg p-2">Revealed previous server seed: <span className="text-ink">{revealed}</span></p>}
          <button onClick={rotate} disabled={busy} className={`${chip} mt-1`}>{busy ? "Rotating…" : "Rotate seed"}</button>
        </div>
      )}
    </section>
  );
}

interface GameProps {
  settings: Settings;
  disabled: boolean;
  balance: number;
  onError: (s: string | null) => void;
  onFair: (fn: (f: Fairness | null) => Fairness | null) => void;
}
