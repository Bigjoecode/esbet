import "server-only";

/**
 * Telegram delivery for staff alerts and the live activity feed.
 *
 * Turned on by setting TELEGRAM_BOT_TOKEN (from @BotFather). Messages go to every chat
 * that has messaged the bot and been detected (stored in feed_sync), or to the chat ids
 * listed in TELEGRAM_CHAT_ID. Sending is best-effort: a Telegram outage never breaks the
 * action that caused the alert.
 */
import { query } from "./db";

const CHATS_KEY = "telegram:chats";
const api = (method: string) => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export const telegramOn = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);

/**
 * Fetch that tolerates this host freezing the Node event loop between requests: a pooled
 * HTTPS connection can go dead while paused, so the next reuse throws "fetch failed". We
 * ask the server to close the connection (no reuse) and retry once on a fresh one.
 */
async function tgFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(init.headers as Record<string, string>), Connection: "close" };
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetch(url, { ...init, headers, signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/** Who alerts go to: the chat ids in TELEGRAM_CHAT_ID, else the chats detected from the bot. */
export async function telegramChats(): Promise<string[]> {
  const fixed = (process.env.TELEGRAM_CHAT_ID ?? "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  if (fixed.length) return fixed;
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [CHATS_KEY])).rows[0];
  try {
    const saved = row?.info ? JSON.parse(row.info) : [];
    return Array.isArray(saved) ? saved.map((c: { id: string }) => String(c.id)) : [];
  } catch {
    return [];
  }
}

/** Escape the few characters Telegram's HTML mode treats specially. */
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c);

/** Build a Telegram message: a bold title, the lines, then the link if any. */
export function telegramText(title: string, lines: string[], action?: { label: string; url: string }): string {
  const body = lines.filter(Boolean).map(esc).join("\n");
  const tail = action ? `\n\n<a href="${esc(action.url)}">${esc(action.label)}</a>` : "";
  return `<b>${esc(title)}</b>${body ? `\n\n${body}` : ""}${tail}`;
}

/** Send one message to every chat. Returns true if at least one chat received it. */
export async function sendTelegram(html: string): Promise<boolean> {
  if (!telegramOn()) return false;
  const chats = await telegramChats();
  if (chats.length === 0) return false;
  let ok = false;
  for (const chat of chats) {
    try {
      const res = await tgFetch(api("sendMessage"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      if (res.ok) ok = true;
      else console.error(`Telegram sendMessage: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    } catch (err) {
      console.error(`Telegram send failed: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }
  return ok;
}

interface Chat {
  id: string;
  name: string;
}

/**
 * Ask Telegram which chats have messaged the bot recently and remember them, so alerts
 * keep reaching the owner after those messages age out of Telegram's 24-hour window.
 */
export async function discoverChats(): Promise<Chat[]> {
  if (!telegramOn()) throw new Error("Telegram is not set up.");
  const res = await tgFetch(api("getUpdates"));
  if (!res.ok) throw new Error(`Telegram getUpdates: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { ok: boolean; result?: { message?: { chat?: { id: number; type: string; title?: string; first_name?: string; username?: string } } }[] };
  const found = new Map<string, string>();
  for (const update of body.result ?? []) {
    const chat = update.message?.chat;
    if (!chat) continue;
    found.set(String(chat.id), chat.title || chat.first_name || chat.username || chat.type || String(chat.id));
  }
  // keep chats found before, add the new ones
  const existing = new Map<string, string>();
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [CHATS_KEY])).rows[0];
  try {
    for (const c of (row?.info ? JSON.parse(row.info) : []) as Chat[]) existing.set(String(c.id), c.name);
  } catch {}
  for (const [id, name] of found) existing.set(id, name);
  const chats = [...existing].map(([id, name]) => ({ id, name }));
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [CHATS_KEY, Date.now(), JSON.stringify(chats)],
  );
  return chats;
}

/** How many chats alerts currently reach. */
export async function telegramChatCount(): Promise<number> {
  return (await telegramChats()).length;
}
