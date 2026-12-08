import { selectionState } from "@/lib/engine";
import type { SelectionState } from "@/lib/types";

/** Current odds and settlement result for a batch of selection keys. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? body.keys.filter((k) => typeof k === "string") : [];
  if (keys.length === 0 || keys.length > 300) {
    return Response.json({ error: "Send between 1 and 300 selection keys" }, { status: 400 });
  }
  const now = Date.now();
  const states: Record<string, SelectionState | null> = {};
  for (const key of new Set<string>(keys)) states[key] = selectionState(key, now);
  return Response.json({ states }, { headers: { "Cache-Control": "no-store" } });
}
