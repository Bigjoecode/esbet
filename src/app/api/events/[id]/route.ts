import { connection } from "next/server";
import { getEvent } from "@/lib/odds";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const event = await getEvent(id, Date.now());
  if (!event) return Response.json({ error: "Event not found" }, { status: 404 });
  return Response.json({ event }, { headers: { "Cache-Control": "no-store" } });
}
