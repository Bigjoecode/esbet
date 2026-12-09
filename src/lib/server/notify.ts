import "server-only";

/**
 * Email notifications, for staff and for customers.
 *
 * Staff get an alert when something needs them or is worth knowing: a new customer, a
 * deposit to check, a withdrawal to pay, a large bet or win, a back office sign-in.
 * Customers get a welcome email, updates on their deposits and withdrawals, their wins
 * and changes to their account.
 *
 * Emails go out after the response, so a slow or failing mail server never delays or
 * breaks the action that caused them. Customer emails, apart from the welcome, only go
 * to a verified address: an address someone mistyped must not receive account details.
 */
import { after } from "next/server";
import { ApiError } from "./auth";
import { query } from "./db";
import { emailMode, sendEmail, type EmailAction } from "./email";

export const SITE_URL = (process.env.SITE_URL ?? "https://esbet.online").replace(/\/$/, "");

export const STAFF_EVENTS = {
  signup: "A new customer signs up",
  deposit: "A deposit request needs checking",
  withdrawal: "A withdrawal request needs paying",
  bigBet: "A large bet is placed",
  bigWin: "A large win is paid",
  signin: "Someone signs in to the back office, or it locks after wrong passwords",
} as const;
export const CUSTOMER_EVENTS = {
  welcome: "Welcome email when an account is opened",
  payments: "Deposit and withdrawal updates: received, approved, paid or rejected",
  wins: "Bet won, with the amount paid",
  account: "Account changes by staff: suspended, restored, balance adjusted",
} as const;
export type StaffEvent = keyof typeof STAFF_EVENTS;
export type CustomerEvent = keyof typeof CUSTOMER_EVENTS;

export interface NotifySettings {
  /** staff addresses for alerts; empty means the site's own mailbox */
  staff: string[];
  admin: Record<StaffEvent, boolean>;
  customer: Record<CustomerEvent, boolean>;
  /** dollars: alert on a stake or a win at least this large */
  bigBet: number;
  bigWin: number;
}

const KEY = "notify:settings";
const MAX_STAFF = 5;
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 120;

export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function getNotifySettings(): Promise<NotifySettings> {
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [KEY])).rows[0];
  let saved: Partial<NotifySettings> = {};
  try {
    saved = row?.info ? JSON.parse(row.info) : {};
  } catch {}
  const flags = <T extends string>(keys: T[], given: Partial<Record<T, unknown>> | undefined) =>
    Object.fromEntries(keys.map((k) => [k, given?.[k] !== false])) as Record<T, boolean>;
  return {
    staff: Array.isArray(saved.staff) ? saved.staff.filter((s): s is string => typeof s === "string" && isEmail(s)) : [],
    admin: flags(Object.keys(STAFF_EVENTS) as StaffEvent[], saved.admin),
    customer: flags(Object.keys(CUSTOMER_EVENTS) as CustomerEvent[], saved.customer),
    bigBet: Number(saved.bigBet) > 0 ? Number(saved.bigBet) : 500,
    bigWin: Number(saved.bigWin) > 0 ? Number(saved.bigWin) : 1000,
  };
}

/** Staff: choose who gets alerts and which emails are sent. */
export async function saveNotifySettings(adminId: string, input: unknown) {
  const body = (input ?? {}) as Partial<Record<keyof NotifySettings, unknown>>;
  const typed = Array.isArray(body.staff) ? body.staff : String(body.staff ?? "").split(/[\s,;]+/);
  const staff = [...new Set(typed.map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
  const bad = staff.find((s) => !isEmail(s));
  if (bad) throw new ApiError(400, `"${bad}" is not a valid email address.`);
  if (staff.length > MAX_STAFF) throw new ApiError(400, `Enter up to ${MAX_STAFF} staff addresses.`);
  const amount = (v: unknown, label: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000) throw new ApiError(400, `${label}: enter a whole dollar amount.`);
    return n;
  };
  const pick = <T extends string>(keys: T[], given: unknown) =>
    Object.fromEntries(keys.map((k) => [k, (given as Record<string, unknown> | undefined)?.[k] === true])) as Record<T, boolean>;
  const next: NotifySettings = {
    staff,
    admin: pick(Object.keys(STAFF_EVENTS) as StaffEvent[], body.admin),
    customer: pick(Object.keys(CUSTOMER_EVENTS) as CustomerEvent[], body.customer),
    bigBet: amount(body.bigBet, "Large bet"),
    bigWin: amount(body.bigWin, "Large win"),
  };
  const now = Date.now();
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [KEY, now, JSON.stringify(next)],
  );
  await query("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [
    now,
    adminId,
    "set notifications",
    "email notifications",
    `Staff alerts to ${staff.length ? staff.join(", ") : "the site mailbox"}`,
  ]);
}

/** Where staff alerts go: the chosen addresses, or the site's own mailbox. */
const staffInbox = (settings: NotifySettings) =>
  settings.staff.length > 0 ? settings.staff : process.env.SMTP_USER && isEmail(process.env.SMTP_USER) ? [process.env.SMTP_USER] : [];

/** Run after the response is sent. Outside a request (a script, a test) it simply runs now. */
function later(task: () => Promise<unknown>) {
  const run = () => task().catch((err) => console.error("Notification failed:", err instanceof Error ? err.message : err));
  try {
    after(run);
  } catch {
    void run();
  }
}

interface Message {
  subject: string;
  lines: string[];
  action?: EmailAction;
}

/** "Ada Obi (+1 202 555 0123)", for staff alerts. */
export async function customerLabel(userId: string) {
  const user = (await query("SELECT name, phone FROM users WHERE id = $1", [userId])).rows[0];
  return user ? `${user.name} (${user.phone})` : "A customer";
}

/** Alert staff. `build` runs only when this alert is switched on. */
export function notifyStaff(event: StaffEvent, build: (settings: NotifySettings) => Message | null | Promise<Message | null>) {
  if (emailMode() === "off") return;
  later(async () => {
    const settings = await getNotifySettings();
    if (!settings.admin[event]) return;
    const to = staffInbox(settings);
    const message = await build(settings);
    if (to.length === 0 || !message) return;
    await sendEmail(to, `[ESBet staff] ${message.subject}`, message.lines, message.action);
  });
}

/**
 * Email a customer. Only to a verified address, except the welcome email, which goes to
 * the address they just gave. `always` is for security emails that cannot be switched off.
 */
export function notifyCustomer(userId: string, event: CustomerEvent | "always", build: (user: { name: string }) => Message) {
  if (emailMode() === "off") return;
  later(async () => {
    if (event !== "always" && !(await getNotifySettings()).customer[event]) return;
    const user = (await query("SELECT name, email, email_verified FROM users WHERE id = $1", [userId])).rows[0];
    if (!user?.email || (!user.email_verified && event !== "welcome")) return;
    const first = String(user.name ?? "").split(" ")[0] || "there";
    const message = build({ name: first });
    await sendEmail(user.email, message.subject, [`Hi ${first},`, ...message.lines], message.action);
  });
}

export const link = (label: string, path: string): EmailAction => ({ label, url: `${SITE_URL}${path}` });
