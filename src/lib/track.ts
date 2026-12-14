/**
 * Live-activity beacons for the owner's Telegram feed. Fire-and-forget: a failed or slow
 * beacon never affects the page. Each visit gets a random session id (kept for the tab only),
 * so the server can tell one visitor's actions apart and avoid repeat pings. No personal data
 * is sent from here — the server adds the IP and, for a signed-in customer, their name.
 */
const SID_KEY = "esbet:sid";
const ARRIVED_KEY = "esbet:arrived";

function sessionId(): string {
  try {
    let sid = sessionStorage.getItem(SID_KEY);
    if (!sid) {
      sid = (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^a-zA-Z0-9-]/g, "");
      sessionStorage.setItem(SID_KEY, sid);
    }
    return sid;
  } catch {
    return "";
  }
}

export type LiveEvent = "arrival" | "depositOpen" | "withdrawStart" | "betPlacing";

export function track(event: LiveEvent) {
  try {
    // arrival is sent once per tab session
    if (event === "arrival") {
      if (sessionStorage.getItem(ARRIVED_KEY)) return;
      sessionStorage.setItem(ARRIVED_KEY, "1");
    }
    const sid = sessionId();
    if (!sid) return;
    const payload = JSON.stringify({ event, sid });
    const blob = new Blob([payload], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/track", blob)) return;
    void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
  } catch {
    // tracking must never break the page
  }
}
