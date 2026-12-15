import "server-only";

import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { LIMITS } from "../format";
import { query, transaction } from "./db";
import { demoCredits } from "./mode";
import { link, notifyStaff } from "./notify";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

const COOKIE = "esbet_session";
const SESSION_DAYS = 30;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Turn thrown ApiErrors into JSON responses; anything else is a 500 with no detail leaked. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) {
      return Response.json({ error: err.message, ...err.extra }, { status: err.status });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
  }
}

/** Reject cross-site POSTs. Session cookies are SameSite=Lax; this is a second check. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (new URL(origin).host !== host) throw new ApiError(403, "Request blocked.");
}

/**
 * Mobile numbers from any country, stored in international form: + and 8 to 15 digits.
 * A number must come with its country code (+1…, +44…, or 00…). The one exception is the
 * Nigerian local form (0803…, 234803…), which accounts opened before international
 * sign-up still log in with.
 */
export function normalizePhone(input: unknown): string | null {
  const raw = String(input ?? "").replace(/[\s\-().]/g, "");
  const local = /^(?:234|0)([789][01]\d{8})$/.exec(raw);
  if (local) return `+234${local[1]}`;
  const intl = /^(?:\+|00)([1-9]\d{7,14})$/.exec(raw);
  return intl ? `+${intl[1]}` : null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, saltHex, hashHex] = stored.split("$");
  const expected = Buffer.from(hashHex ?? "", "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex ?? "", "hex"), 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** A short referral code without look-alike characters (no 0/O, 1/I). */
export function newRefCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(8), (b) => alphabet[b % alphabet.length]).join("");
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  await query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    sha256(token),
    userId,
    expires,
  ]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function register(input: { name: unknown; phone: unknown; email?: unknown; password: unknown; adult: unknown; ref?: unknown }) {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  const phone = normalizePhone(input.phone);
  const password = String(input.password ?? "");
  if (name.length < 2 || name.length > 60) throw new ApiError(400, "Enter your name.", { field: "name" });
  if (!phone) throw new ApiError(400, "Enter your mobile number with its country code, like +1 202 555 0123.", { field: "phone" });
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    throw new ApiError(400, "Enter a valid email address. We use it to verify your account and reset your password.", { field: "email" });
  }
  if (password.length < 8 || password.length > 200) {
    throw new ApiError(400, "Password must be at least 8 characters.", { field: "password" });
  }
  if (input.adult !== true) throw new ApiError(400, "You must confirm you are 18 or older.", { field: "adult" });

  const refInput = String(input.ref ?? "").trim().toUpperCase();
  let referredBy: string | null = null;
  if (refInput) {
    referredBy = (await query("SELECT id FROM users WHERE ref_code = $1 AND NOT blocked", [refInput])).rows[0]?.id ?? null;
    if (!referredBy) throw new ApiError(400, "That referral code is not valid. Check it or leave it empty.", { field: "ref" });
  }

  const id = randomUUID();
  const now = Date.now();
  // a free starting balance only when the site runs on demo credits
  const start = demoCredits() ? LIMITS.startingBalance * 100 : 0;
  const passwordHash = await hashPassword(password);
  await transaction(async (q) => {
    const taken = await q("SELECT 1 FROM users WHERE phone = $1", [phone]);
    if (taken.rows.length > 0) {
      throw new ApiError(409, "An account with this number already exists. Log in instead.", { field: "phone" });
    }
    const emailTaken = await q("SELECT 1 FROM users WHERE LOWER(email) = $1 AND email_verified", [email]);
    if (emailTaken.rows.length > 0) {
      throw new ApiError(409, "An account with this email already exists. Log in instead.", { field: "email" });
    }
    await q(
      "INSERT INTO users (id, phone, name, email, password_hash, balance_kobo, demo_funded, created_at, ref_code, referred_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [id, phone, name, email, passwordHash, start, start > 0, now, newRefCode(), referredBy],
    );
    if (start === 0) return;
    await q("INSERT INTO transactions (user_id, at, type, amount_kobo, note) VALUES ($1, $2, 'deposit', $3, $4)", [
      id,
      now,
      start,
      "Welcome demo credits",
    ]);
  });
  await startSession(id);
  return id;
}

export async function login(input: { phone: unknown; password: unknown }) {
  const wrong = new ApiError(401, "Phone number or password is incorrect.");
  const phone = normalizePhone(input.phone);
  const password = String(input.password ?? "");
  const found = phone ? await query("SELECT * FROM users WHERE phone = $1", [phone]) : { rows: [] };
  const user = found.rows[0];
  if (!user) {
    // spend the same time as a real check so responses do not reveal which numbers have accounts
    await hashPassword(password);
    throw wrong;
  }
  const now = Date.now();
  if (user.blocked) throw new ApiError(403, "This account is suspended. Contact support.");
  if (Number(user.locked_until) > now) {
    throw new ApiError(429, `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    const failed = Number(user.failed_logins) + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await query("UPDATE users SET failed_logins = $1, locked_until = $2 WHERE id = $3", [
      lock ? 0 : failed,
      lock ? now + LOCK_MINUTES * 60_000 : 0,
      user.id,
    ]);
    throw wrong;
  }
  await query("UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = $1", [user.id]);
  await query("DELETE FROM sessions WHERE expires_at < $1", [now]);
  await startSession(user.id);
  return user.id as string;
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  jar.delete(COOKIE);
}

/** The signed-in user's id, or null. */
export async function currentUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const res = await query("SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > $2", [
    sha256(token),
    Date.now(),
  ]);
  return res.rows[0]?.user_id ?? null;
}

/** Back-office staff are the accounts whose phone numbers are listed in ADMIN_PHONES (comma-separated). */
/** How many ADMIN_PHONES entries are usable, and how many are not written as a valid number. No numbers are revealed. */
export function adminPhoneCheck() {
  const entries = (process.env.ADMIN_PHONES ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const valid = entries.filter((p) => normalizePhone(p)).length;
  return { recognised: valid, notRecognised: entries.length - valid };
}

export function isAdminPhone(phone: unknown): boolean {
  const admins = (process.env.ADMIN_PHONES ?? "").split(",").map((p) => normalizePhone(p)).filter(Boolean);
  return typeof phone === "string" && admins.includes(phone);
}

/* ---------- back office password ---------- */

const ADMIN_COOKIE = "esbet_admin";
const ADMIN_SESSION_HOURS = 12;
const ADMIN_MIN_LENGTH = 10;
/** The id recorded in the activity log for actions taken after signing in with the admin password. */
export const PASSWORD_ADMIN_ID = "admin";

const adminPassword = () => process.env.ADMIN_PASSWORD ?? "";
/** The back office password is ADMIN_PASSWORD. Anything shorter than ten characters is ignored. */
export const adminPasswordSet = () => adminPassword().length >= ADMIN_MIN_LENGTH;
// sessions carry this, so changing the password signs everyone out
const passwordMark = () => sha256(`admin:${adminPassword()}`).slice(0, 16);

/** Sign in to the back office with the admin password. Five wrong tries lock it for fifteen minutes. */
export async function adminLogin(input: unknown) {
  // 404, not 403: without a password set there is no password login to speak of
  if (!adminPasswordSet()) throw new ApiError(404, "Not found.");
  const now = Date.now();
  const guard = (await query("SELECT fetched_at, info FROM feed_sync WHERE key = 'admin:login'")).rows[0];
  if (Number(guard?.fetched_at ?? 0) > now) {
    throw new ApiError(429, `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
  }
  const given = createHash("sha256").update(String(input ?? "")).digest();
  const expected = createHash("sha256").update(adminPassword()).digest();
  if (!timingSafeEqual(given, expected)) {
    const failed = Number(guard?.info ?? 0) + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await query(
      "INSERT INTO feed_sync (key, fetched_at, info) VALUES ('admin:login', $1, $2) ON CONFLICT (key) DO UPDATE SET fetched_at = EXCLUDED.fetched_at, info = EXCLUDED.info",
      [lock ? now + LOCK_MINUTES * 60_000 : 0, lock ? "0" : String(failed)],
    );
    if (lock) {
      await notifyStaff("signin", () => ({
        subject: "Back office locked after wrong passwords",
        lines: [
          `Someone entered a wrong back office password ${MAX_FAILED_LOGINS} times in a row, so sign-in is locked for ${LOCK_MINUTES} minutes.`,
          "If this was not you or another staff member, change ADMIN_PASSWORD in Vercel and redeploy.",
        ],
      }));
    }
    throw new ApiError(401, "Wrong password.");
  }
  await query("DELETE FROM feed_sync WHERE key = 'admin:login' OR (key LIKE 'admin:s:%' AND fetched_at < $1)", [now]);
  const token = randomBytes(32).toString("base64url");
  await query("INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3)", [
    `admin:s:${sha256(token)}`,
    now + ADMIN_SESSION_HOURS * 3_600_000,
    passwordMark(),
  ]);
  await query("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, 'sign in', 'back office', 'with the admin password')", [now, PASSWORD_ADMIN_ID]);
  const from = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  await notifyStaff("signin", () => ({
    subject: "Someone signed in to the back office",
    lines: [
      `The back office was signed in to with the admin password on ${new Date(now).toUTCString()}${from ? `, from internet address ${from}` : ""}.`,
      "If this was not you or another staff member, change ADMIN_PASSWORD in Vercel and redeploy: that signs everyone out.",
    ],
    action: link("Open the activity log", "/admin#log"),
  }));
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_HOURS * 3600,
  });
}

export async function adminLogout() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) await query("DELETE FROM feed_sync WHERE key = $1", [`admin:s:${sha256(token)}`]);
  jar.delete(ADMIN_COOKIE);
}

/** True when this browser signed in with the current admin password and the session has not expired. */
export async function isPasswordAdmin(): Promise<boolean> {
  if (!adminPasswordSet()) return false;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1 AND fetched_at > $2", [`admin:s:${sha256(token)}`, Date.now()])).rows[0];
  return row?.info === passwordMark();
}

export async function requireAdminId(): Promise<string> {
  if (await isPasswordAdmin()) return PASSWORD_ADMIN_ID;
  const id = await currentUserId();
  if (!id) throw new ApiError(404, "Not found.");
  const user = (await query("SELECT phone, blocked FROM users WHERE id = $1", [id])).rows[0];
  // 404, not 403: do not confirm to outsiders that an admin area exists
  if (!user || user.blocked || !isAdminPhone(user.phone)) throw new ApiError(404, "Not found.");
  return id;
}

export async function requireUserId(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw new ApiError(401, "Log in to continue.");
  return id;
}
