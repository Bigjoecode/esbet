import EventsView from "@/components/EventsView";

export const metadata = { title: "Live betting" };

export default function LivePage() {
  return (
    <>
      <h1 className="mb-1 font-display text-3xl font-bold uppercase tracking-wide">Live betting</h1>
      <p className="mb-5 text-sm text-muted">Every match in play right now. Odds refresh every 5 seconds.</p>
      <EventsView show="live" />
    </>
  );
}
