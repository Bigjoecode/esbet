import { assertSameOrigin, currentUserId, handle } from "@/lib/server/auth";
import { trackLive } from "@/lib/server/notify";

/** The visitor's address, from the proxy headers the server sits behind. */
function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "";
}

/**
 * Live-activity beacon from the site: someone arrived, opened the deposit page, started a
 * withdrawal, or is placing a bet. Sent to Telegram, deduplicated per visitor session.
 * Public (no sign-in) but same-origin only, and it never trusts anything but the event name.
 */
export function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const event = String(body.event ?? "").slice(0, 32);
    const sid = String(body.sid ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
    if (event && sid) await trackLive(event, sid, clientIp(request), await currentUserId());
    return Response.json({ ok: true });
  });
}
