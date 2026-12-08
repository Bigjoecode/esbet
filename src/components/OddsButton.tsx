"use client";

import { useEffect, useState } from "react";
import { oddsText } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import type { Market, Selection, SportEvent } from "@/lib/types";
import Icon from "./Icon";

const SHORT: Record<string, string> = { over: "Over", under: "Under", yes: "Yes", no: "No", odd: "Odd", even: "Even" };

/** Compact label for list views, e.g. "1", "O 2.5", "1 (-4.5)". */
export function shortLabel(market: Market, sel: Selection): string {
  const [type, arg] = market.id.split(":");
  if (type === "hcp") {
    const line = Number(arg) * (sel.id === "1" ? 1 : -1);
    return `${sel.id} (${line > 0 ? "+" : ""}${line})`;
  }
  if (type === "tot" || type === "ou") return `${sel.id === "over" ? "O" : "U"} ${arg}`;
  return SHORT[sel.id] ?? sel.id;
}

export default function OddsButton({
  event,
  market,
  selection,
  label,
}: {
  event: SportEvent;
  market: Market;
  selection: Selection;
  label: string;
}) {
  const key = `${event.id}|${market.id}|${selection.id}`;
  const slip = useStore((s) => s.slip);
  const selected = slip.some((s) => s.key === key);
  const odds = selection.odds;

  // remember the previous price so a move can flash up or down
  const [prev, setPrev] = useState(odds);
  const [move, setMove] = useState<"up" | "down" | null>(null);
  if (odds !== prev) {
    setPrev(odds);
    setMove(odds !== null && prev !== null ? (odds > prev ? "up" : "down") : null);
  }
  useEffect(() => {
    if (!move) return;
    const t = setTimeout(() => setMove(null), 2500);
    return () => clearTimeout(t);
  }, [move, prev]);

  if (odds === null) {
    return (
      <button
        type="button"
        disabled
        aria-label={`${label}: suspended`}
        className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-md bg-surface-2/50 text-muted/60"
      >
        <Icon name="lock" size={14} />
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${event.home} v ${event.away}, ${market.name}, ${selection.label}, odds ${oddsText(odds)}`}
      onClick={() =>
        actions.toggle({
          key,
          eventId: event.id,
          marketId: market.id,
          selectionId: selection.id,
          home: event.home,
          away: event.away,
          leagueName: event.leagueName,
          marketName: market.name,
          selectionLabel: selection.label,
          startTime: event.startTime,
          odds,
          live: event.status === "live",
        })
      }
      className={`flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1.5 transition-colors duration-150 active:scale-[0.97] ${
        selected
          ? "bg-volt text-bg"
          : "bg-surface-2 text-ink hover:bg-surface-3"
      }`}
    >
      <span className={`max-w-full truncate text-xs leading-none ${selected ? "text-bg/70" : "text-muted"}`}>
        {label}
      </span>
      <span
        className={`flex items-center gap-0.5 text-sm font-bold leading-none tabular-nums ${
          selected ? "" : move === "up" ? "text-up" : move === "down" ? "text-down" : ""
        }`}
      >
        {oddsText(odds)}
        {move && !selected && <Icon name={move} size={12} />}
      </span>
    </button>
  );
}
