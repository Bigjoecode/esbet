import { getEvent } from "@/lib/engine";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEvent(id, Date.now());
  if (!event) return Response.json({ error: "Event not found" }, { status: 404 });
  return Response.json({ event }, { headers: { "Cache-Control": "no-store" } });
}
