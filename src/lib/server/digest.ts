import "server-only";

/**
 * The daily "today's top matches" email. Sent once a day to customers who have a verified
 * email, are not suspended, and have not unsubscribed. Every email carries a one-click
 * unsubscribe link and header, so it is safe (and polite) to send regularly.
 *
 * Sending is guarded so it goes out at most once per calendar day, however often the cron
 * calls it, and it is skipped entirely when the "digest" customer email is switched off.
 */
import { createHmac, randomBytes } from "node:crypto";
import { listEvents } from "../odds";
import { query } from "./db";
import { emailMode, sendEmail } from "./email";
import { getNotifySettings, link, SITE_URL } from "./notify";

/** How far ahead a match may start to be "today's". */
const WINDOW_MS = 36 * 60 * 60_000;
const MAX_MATCHES = 6;

let secret: string | null = null;
async function unsubSecret(): Promise<string> {
  if (secret) return secret;
  await query("INSERT INTO feed_sync (key, info) VALUES ('digest:secret', $1) ON CONFLICT (key) DO NOTHING", [randomBytes(32).toString("hex")]);
  secret = (await query("SELECT info FROM feed_sync WHERE key = 'digest:secret'")).rows[0].info as string;
  return secret;
}

async function tokenFor(userId: string): Promise<string> {
  return createHmac("sha256", await unsubSecret()).update(`unsub:${userId}`).digest("hex").slice(0, 32);
}

/** The unsubscribe link for one customer. Also used as the List-Unsubscribe header. */
export async function unsubscribeUrl(userId: string): Promise<string> {
  return `${SITE_URL}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${await tokenFor(userId)}`;
}

/** Turn off the daily email for a customer, if the token matches. Returns true if it applied. */
export async function applyUnsubscribe(userId: string, token: string): Promise<boolean> {
  if (!userId || !token || token !== (await tokenFor(userId))) return false;
  await query("UPDATE users SET marketing_opt_out = TRUE WHERE id = $1", [userId]);
  return true;
}

interface DigestMatch {
  home: string;
  away: string;
  league: string;
  startTime: number;
  picks: { label: string; odds: number }[];
}

/** The matches to feature today: the soonest upcoming games with live prices. */
export async function topMatches(now: number): Promise<DigestMatch[]> {
  const events = await listEvents(now).catch(() => []);
  const upcoming = events
    .filter((e) => e.status === "upcoming" && e.startTime > now && e.startTime < now + WINDOW_MS)
    .sort((a, b) => a.startTime - b.startTime)
    .slice(0, MAX_MATCHES);
  return upcoming.map((e) => {
    const main = e.markets.find((m) => m.group === "main" && !m.suspended) ?? e.markets[0];
    const picks = (main?.selections ?? [])
      .filter((s) => typeof s.odds === "number" && s.odds! > 1)
      .slice(0, 3)
      .map((s) => ({ label: s.label, odds: s.odds as number }));
    return { home: e.home, away: e.away, league: e.leagueName, startTime: e.startTime, picks };
  });
}

function matchLines(matches: DigestMatch[]): string[] {
  const when = (ts: number) => new Date(ts).toLocaleString("en-US", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  return matches.map((m) => {
    const prices = m.picks.length ? "  —  " + m.picks.map((p) => `${p.label} ${p.odds.toFixed(2)}`).join("  ·  ") : "";
    return `${m.home} v ${m.away}  (${m.league}, ${when(m.startTime)})${prices}`;
  });
}

/**
 * Send today's digest if it has not gone out yet today and the digest email is switched on.
 * Returns how many customers it was sent to, or null if it was skipped.
 */
export async function sendDailyDigest(force = false): Promise<{ sent: number; matches: number } | null> {
  if (emailMode() === "off") return null;
  const settings = await getNotifySettings();
  if (!settings.customer.digest) return null;

  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD, UTC
  if (!force) {
    const claimed = await query(
      `INSERT INTO feed_sync (key, info) VALUES ('digest:last', $1)
       ON CONFLICT (key) DO UPDATE SET info = $1 WHERE feed_sync.info IS DISTINCT FROM $1
       RETURNING key`,
      [today],
    );
    if (claimed.rows.length === 0) return null; // already sent today
  }

  const now = Date.now();
  const matches = await topMatches(now);
  if (matches.length === 0) return { sent: 0, matches: 0 };

  const recipients = (
    await query("SELECT id, name, email FROM users WHERE email IS NOT NULL AND email_verified AND NOT blocked AND NOT marketing_opt_out LIMIT 5000")
  ).rows;

  const lines = matchLines(matches);
  let sent = 0;
  for (const u of recipients) {
    const first = String(u.name ?? "").split(" ")[0] || "there";
    const unsub = await unsubscribeUrl(u.id);
    const body = [
      `Hi ${first},`,
      "Here are today's top matches on ESBet:",
      ...lines,
      "Odds can change — tap below for the latest and to place a bet.",
      `To stop these daily emails, unsubscribe here: ${unsub}`,
    ];
    const ok = await sendEmail(u.email, "Today's top matches on ESBet", body, link("See today's matches", "/"), { listUnsubscribe: unsub });
    if (ok) sent++;
  }
  return { sent, matches: matches.length };
}
