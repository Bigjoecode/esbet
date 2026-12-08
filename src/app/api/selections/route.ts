import { selectionStates } from "@/lib/odds";

/** Current odds and settlement result for a batch of selection keys. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? body.keys.filter((k) => typeof k === "string") : [];
  if (keys.length === 0 || keys.length > 300) {
    return Response.json({ error: "Send between 1 and 300 selection keys" }, { status: 400 });
  }
  const states = await selectionStates([...new Set<string>(keys)], Date.now());
  return Response.json({ states }, { headers: { "Cache-Control": "no-store" } });
}
