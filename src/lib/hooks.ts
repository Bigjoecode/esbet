"use client";

import { useEffect, useState } from "react";
import type { SelectionState } from "./types";

interface PollState<T> {
  url: string | null;
  data: T | null;
  error: string | null;
}

/** Fetch a JSON endpoint and re-fetch it on an interval while the tab is visible. */
export function usePoll<T>(url: string | null, intervalMs: number) {
  const [state, setState] = useState<PollState<T>>({ url, data: null, error: null });

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(url, { cache: "no-store" });
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setState({ url, data: null, error: body?.error ?? "Could not load data" });
        else setState({ url, data: body as T, error: null });
      } catch {
        if (!cancelled) {
          setState((prev) => ({
            url,
            data: prev.url === url ? prev.data : null,
            error: "Connection problem. Retrying…",
          }));
        }
      }
    };
    load();
    const timer = setInterval(load, intervalMs);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [url, intervalMs]);

  // results belonging to a previous url are hidden until the new one loads
  const current = state.url === url;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: Boolean(url) && !(current && (state.data || state.error)),
  };
}

export async function fetchSelections(
  keys: string[],
): Promise<Record<string, SelectionState | null> | null> {
  if (keys.length === 0) return {};
  try {
    const res = await fetch("/api/selections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keys }),
    });
    if (!res.ok) return null;
    return (await res.json()).states;
  } catch {
    return null;
  }
}
