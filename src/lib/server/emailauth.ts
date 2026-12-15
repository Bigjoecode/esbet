import "server-only";

/**
 * Email verification and password reset, both by a 6-digit code sent to the
 * account's email address. Codes last 15 minutes and allow 5 guesses.
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { ApiError, hashPassword, normalizePhone, startSession, verifyPassword } from "./auth";
import { query, transaction, type Row } from "./db";
import { emailMode, sendEmail } from "./email";
import { link, notifyCustomer } from "./notify";

type Purpose = "verify" | "reset";

const CODE_MINUTES = 15;
const MAX_GUESSES = 5;
const WAIT_SECONDS = 60;
const MAX_PER_HOUR = 5;

const hashCode = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest();

export function normalizeEmail(input: unknown): string | null {
  const email = String(input ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120 ? email : null;
}

/** Create a code and email it. Throws if the user is asking too often or the email cannot be sent. */
async function issueCode(userId: string, purpose: Purpose, email: string) {
  const now = Date.now();
  const recent = await query(
    "SELECT created_at FROM email_codes WHERE user_id = $1 AND purpose = $2 AND created_at > $3 ORDER BY created_at DESC",
    [userId, purpose, now - 3_600_000],
  );
  if (recent.rows.length >= MAX_PER_HOUR) throw new ApiError(429, "Too many codes requested. Try again in an hour.");
  if (recent.rows[0] && now - Number(recent.rows[0].created_at) < WAIT_SECONDS * 1000) {
    throw new ApiError(429, "We just sent you a code. Wait a minute before asking for another.");
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await query("DELETE FROM email_codes WHERE created_at < $1", [now - 86_400_000]);
  // only the newest code works
  await query("UPDATE email_codes SET used = TRUE WHERE user_id = $1 AND purpose = $2", [userId, purpose]);
  const row = await query(
    "INSERT INTO email_codes (user_id, purpose, email, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    [userId, purpose, email, hashCode(userId, code).toString("hex"), now + CODE_MINUTES * 60_000, now],
  );

  const sent = await sendEmail(
    email,
    purpose === "verify" ? `${code} is your ESBet verification code` : `${code} is your ESBet password reset code`,
    [
      purpose === "verify" ? `Your ESBet verification code is ${code}.` : `Your ESBet password reset code is ${code}.`,
      `It expires in ${CODE_MINUTES} minutes. Never share this code with anyone; ESBet staff will not ask for it.`,
      purpose === "verify"
        ? "If you did not create an ESBet account, ignore this email."
        : "If you did not ask to reset your password, ignore this email. Your password has not changed.",
    ],
  );
  if (!sent) {
    // a code nobody received must not count against the user's limit
    await query("DELETE FROM email_codes WHERE id = $1", [row.rows[0].id]);
    throw new ApiError(502, "We could not send the email. Try again shortly.");
  }
}

/** Check a code. Each call uses up one of the code's guesses, right or wrong. */
async function redeemCode(userId: string, purpose: Purpose, input: unknown): Promise<Row> {
  const wrong = new ApiError(400, "That code is not correct or has expired. Check it or request a new one.", { field: "code" });
  const code = String(input ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) throw wrong;
  // count the guess first, so parallel requests cannot get extra guesses
  const res = await query(
    `UPDATE email_codes SET attempts = attempts + 1
     WHERE id = (SELECT id FROM email_codes WHERE user_id = $1 AND purpose = $2 AND used = FALSE ORDER BY id DESC LIMIT 1)
       AND attempts < $3 AND expires_at > $4
     RETURNING *`,
    [userId, purpose, MAX_GUESSES, Date.now()],
  );
  const row = res.rows[0];
  if (!row) throw wrong;
  const expected = Buffer.from(row.code_hash, "hex");
  const actual = hashCode(userId, code);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw wrong;
  await query("UPDATE email_codes SET used = TRUE WHERE id = $1", [row.id]);
  return row;
}

/**
 * Send a verification code to the account's email. With `email`, save that address first.
 * Replacing an address that is already verified needs the account password, so a stolen
 * session alone cannot redirect password resets.
 */
export async function sendVerification(userId: string, input: { email?: unknown; password?: unknown } = {}) {
  const user = (await query("SELECT email, email_verified, password_hash FROM users WHERE id = $1", [userId])).rows[0];
  if (!user) throw new ApiError(401, "Log in to continue.");

  let email: string | null = user.email;
  if (input.email !== undefined && input.email !== null && input.email !== "") {
    const next = normalizeEmail(input.email);
    if (!next) throw new ApiError(400, "Enter a valid email address.", { field: "email" });
    if (next !== user.email) {
      if (user.email_verified && !(await verifyPassword(String(input.password ?? ""), user.password_hash))) {
        throw new ApiError(403, "Enter your password to change your email address.", { field: "password" });
      }
      const taken = await query("SELECT 1 FROM users WHERE LOWER(email) = $1 AND email_verified AND id <> $2", [next, userId]);
      if (taken.rows.length > 0) throw new ApiError(409, "Another account already uses this email address.", { field: "email" });
      await query("UPDATE users SET email = $1, email_verified = FALSE WHERE id = $2", [next, userId]);
      email = next;
    } else if (user.email_verified) {
      throw new ApiError(400, "This email address is already verified.", { field: "email" });
    }
  } else if (user.email_verified) {
    throw new ApiError(400, "Your email address is already verified.");
  }
  if (!email) throw new ApiError(400, "Add an email address first.", { field: "email" });
  if (emailMode() === "off") return; // saved, but there is no mail service to verify it with
  await issueCode(userId, "verify", email);
}

export async function confirmEmail(userId: string, code: unknown) {
  const row = await redeemCode(userId, "verify", code);
  await transaction(async (q) => {
    const taken = await q("SELECT 1 FROM users WHERE LOWER(email) = $1 AND email_verified AND id <> $2", [row.email, userId]);
    if (taken.rows.length > 0) throw new ApiError(409, "Another account already uses this email address.");
    // only if the address has not been changed since the code was sent
    const res = await q("UPDATE users SET email_verified = TRUE WHERE id = $1 AND email = $2 RETURNING id", [userId, row.email]);
    if (!res.rows[0]) throw new ApiError(400, "Your email address changed. Request a new code.", { field: "code" });
  });
}

/** The account a reset is for: by phone number, or by a verified email address. */
async function findForReset(identifier: unknown): Promise<Row | null> {
  const phone = normalizePhone(identifier);
  const email = phone ? null : normalizeEmail(identifier);
  if (!phone && !email) return null;
  const res = phone
    ? await query("SELECT * FROM users WHERE phone = $1", [phone])
    : await query("SELECT * FROM users WHERE LOWER(email) = $1 AND email_verified", [email]);
  const user = res.rows[0];
  return user && user.email && user.email_verified && !user.blocked ? user : null;
}

/**
 * Email a reset code if the account exists and has a verified email. The caller
 * gets the same answer either way, so this cannot be used to find out who has an account.
 */
export async function requestReset(identifier: unknown) {
  if (emailMode() === "off") throw new ApiError(503, "Password reset by email is not available yet. Contact support.");
  const user = await findForReset(identifier);
  if (!user) return;
  try {
    await issueCode(user.id, "reset", user.email);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err; // rate limits and send failures stay silent too
  }
}

/** Set a new password with a reset code. Signs out every device and logs this one in. */
export async function confirmReset(input: { identifier: unknown; code: unknown; password: unknown }): Promise<string> {
  const password = String(input.password ?? "");
  if (password.length < 8 || password.length > 200) {
    throw new ApiError(400, "Password must be at least 8 characters.", { field: "password" });
  }
  const user = await findForReset(input.identifier);
  if (!user) throw new ApiError(400, "That code is not correct or has expired. Check it or request a new one.", { field: "code" });
  await redeemCode(user.id, "reset", input.code);
  const passwordHash = await hashPassword(password);
  await transaction(async (q) => {
    await q("UPDATE users SET password_hash = $1, failed_logins = 0, locked_until = 0 WHERE id = $2", [passwordHash, user.id]);
    await q("DELETE FROM sessions WHERE user_id = $1", [user.id]);
  });
  await startSession(user.id);
  await notifyCustomer(user.id as string, "always", () => ({
    subject: "Your ESBet password was changed",
    lines: [
      "The password for your ESBet account was just changed with a reset code, and every other device was signed out.",
      "If this was you, there is nothing more to do. If it was not, reply to this email straight away so we can lock your account.",
    ],
    action: link("Open ESBet", "/"),
  }));
  return user.id as string;
}
