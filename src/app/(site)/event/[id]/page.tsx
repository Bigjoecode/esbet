import { Suspense } from "react";
import { ListSkeleton } from "@/components/EventList";
import EventView from "@/components/EventView";

export const metadata = { title: "Match" };

async function Match({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventView id={id} />;
}

export default function EventPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <Match params={params} />
    </Suspense>
  );
}
