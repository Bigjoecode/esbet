import { listEvents } from "@/lib/engine";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const status = q.get("status");
  const events = listEvents(Date.now(), {
    sport: q.get("sport") ?? undefined,
    league: q.get("league") ?? undefined,
    status: status === "live" || status === "upcoming" ? status : undefined,
  });
  const limit = Number(q.get("limit")) || 0;
  return Response.json(
    { events: limit > 0 ? events.slice(0, limit) : events, total: events.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
