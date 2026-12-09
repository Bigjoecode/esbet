import { after, connection } from "next/server";
import { settleDue } from "@/lib/server/settle";
import { listEvents } from "@/lib/odds";

export async function GET(request: Request) {
  await connection();
  const q = new URL(request.url).searchParams;
  const status = q.get("status");
  const except = q.get("exceptSport");
  const all = await listEvents(Date.now(), {
    sport: q.get("sport") ?? undefined,
    league: q.get("league") ?? undefined,
    status: status === "live" || status === "upcoming" ? status : undefined,
  });
  const events = except ? all.filter((ev) => ev.sport !== except) : all;
  // any visitor browsing keeps finished bets settling for everyone, without a scheduler
  after(() => settleDue());
  const limit = Number(q.get("limit")) || 0;
  return Response.json(
    { events: limit > 0 ? events.slice(0, limit) : events, total: events.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
