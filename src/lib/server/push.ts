import "server-only";

/**
 * Web push notifications. The signing keys (VAPID) are created on first use and
 * kept in the database, so there is nothing to configure.
 */
import { generateVAPIDKeys, sendNotification } from "web-push";
import { ApiError } from "./auth";
import { query } from "./db";

interface Keys {
  publicKey: string;
  privateKey: string;
}
let keys: Keys | null = null;

async function vapid(): Promise<Keys> {
  if (keys) return keys;
  await query("INSERT INTO feed_sync (key, info) VALUES ('push:vapid', $1) ON CONFLICT (key) DO NOTHING", [
    JSON.stringify(generateVAPIDKeys()),
  ]);
  keys = JSON.parse((await query("SELECT info FROM feed_sync WHERE key = 'push:vapid'")).rows[0].info) as Keys;
  return keys;
}

export const pushPublicKey = async () => (await vapid()).publicKey;

/**
 * The server sends a request to whatever address a subscription names, so only
 * the browsers' real push services are accepted.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
function allowedEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    const extra = (process.env.PUSH_ALLOW_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
    return url.protocol === "https:" && (PUSH_HOSTS.some((re) => re.test(url.hostname)) || extra.includes(url.host));
  } catch {
    return false;
  }
}

const MAX_DEVICES = 8;

export async function subscribe(userId: string, input: unknown) {
  const sub = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = String(sub.endpoint ?? "");
  const p256dh = String(sub.keys?.p256dh ?? "");
  const auth = String(sub.keys?.auth ?? "");
  const b64 = /^[A-Za-z0-9_-]{16,200}=*$/;
  if (endpoint.length > 1000 || !allowedEndpoint(endpoint) || !b64.test(p256dh) || !b64.test(auth)) {
    throw new ApiError(400, "This browser's notification details were not accepted.");
  }
  await query(
    `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $2, p256dh = $3, auth = $4`,
    [endpoint, userId, p256dh, auth, Date.now()],
  );
  // keep the newest few devices per account
  await query(
    `DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint NOT IN
       (SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${MAX_DEVICES})`,
    [userId],
  );
}

export async function unsubscribe(userId: string, endpoint: unknown) {
  await query("DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2", [userId, String(endpoint ?? "")]);
}

/** Send a notification to every device of a user. Never throws: a failed push must not break settlement. */
export async function notify(userId: string, message: { title: string; body: string; url: string; tag?: string }) {
  try {
    const subs = await query("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1", [userId]);
    if (subs.rows.length === 0) return;
    const { publicKey, privateKey } = await vapid();
    await Promise.all(
      subs.rows.map(async (s) => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(message),
            {
              TTL: 6 * 3600,
              timeout: 10_000,
              vapidDetails: { subject: process.env.VAPID_SUBJECT ?? "https://esbet.vercel.app", publicKey, privateKey },
            },
          );
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // the browser has dropped this subscription
          if (status === 404 || status === 410) await query("DELETE FROM push_subscriptions WHERE endpoint = $1", [s.endpoint]);
          else console.error(`Push failed${status ? ` (HTTP ${status})` : ""}`);
        }
      }),
    );
  } catch (err) {
    console.error("Push failed", err instanceof Error ? err.message : "");
  }
}
