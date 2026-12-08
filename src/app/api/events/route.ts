import { connection } from "next/server";
import { listEvents } from "@/lib/odds";

export async function GET(request: Request) {
  await connection();
  const q = new URL(request.url).searchParams;
  const status = q.get("status");
  const events = await listEvents(Date.now(), {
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
