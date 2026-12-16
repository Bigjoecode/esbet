import "server-only";

/**
 * Back office: figures, lists and the few actions staff can take.
 * Every action is written to admin_log. Callers must check requireAdminId() first.
 */
import { feedStatus, forgetClosedEvents, getEvent } from "../odds";
import type { SlipSelection } from "../types";
import { addTransaction, settleOpenBets } from "./account";
import { randomUUID } from "node:crypto";
import { ApiError, hashPassword, isAdminPhone, newRefCode, normalizePhone } from "./auth";
import { query, transaction, type Query, type Row } from "./db";
import { getMethodSettings, MANUAL_METHODS, METHOD_LABEL, type ManualMethod } from "./manual";
import { emailStatus, sendTestEmail } from "./email";
import { demoCredits, paymentsMode } from "./mode";
import { link, money as dollars, notifyCustomer } from "./notify";
import { discoverChats, sendTelegram, telegramChatCount, telegramOn, telegramText } from "./telegram";
import { saveCasinoSettings } from "./casino";
import { saveRacingSettings } from "./racing";
import { saveWhotSettings } from "./whot";

const money = (kobo: unknown) => Number(kobo ?? 0) / 100;
const DAY = 86_400_000;
const MAX_ADJUSTMENT = 10_000;

const log = (q: Query, adminId: string, action: string, target: string, detail = "") =>
  q("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [
    Date.now(),
    adminId,
    action,
    target,
    detail,
  ]);

const selectionsOf = (row: Row): SlipSelection[] =>
  typeof row.selections === "string" ? JSON.parse(row.selections) : row.selections;

/* ---------- reading ---------- */

async function betFigures(since: number) {
  const [placed, settled] = await Promise.all([
    // free bet stakes are not money in: only cash stakes count
    query("SELECT COUNT(*) AS n, COALESCE(SUM(stake_kobo) FILTER (WHERE NOT freebet), 0) AS staked FROM bets WHERE placed_at > $1", [since]),
    query(
      "SELECT COUNT(*) AS n, COALESCE(SUM(stake_kobo) FILTER (WHERE NOT freebet), 0) AS staked, COALESCE(SUM(payout_kobo), 0) AS paid FROM bets WHERE status <> 'open' AND settled_at > $1",
      [since],
    ),
  ]);
  const staked = money(settled.rows[0].staked);
  const paid = money(settled.rows[0].paid);
  return {
    betsPlaced: Number(placed.rows[0].n),
    stakesPlaced: money(placed.rows[0].staked),
    betsSettled: Number(settled.rows[0].n),
    // what the house kept on bets settled in the period: their stakes minus what was paid back
    profit: staked - paid,
    paidOut: paid,
  };
}

export async function overview() {
  const now = Date.now();
  const [users, open, openBets, payments, closed, today, week, allTime, odds, methods] = await Promise.all([
    query(
      "SELECT COUNT(*) AS n, COALESCE(SUM(balance_kobo), 0) AS balances, COALESCE(SUM(freebet_kobo), 0) AS freebets, COUNT(*) FILTER (WHERE created_at > $1) AS new_today, COUNT(*) FILTER (WHERE blocked) AS blocked, COUNT(*) FILTER (WHERE demo_funded) AS demo, COALESCE(SUM(balance_kobo + freebet_kobo) FILTER (WHERE demo_funded), 0) AS demo_held FROM users",
      [now - DAY],
    ),
    query("SELECT COUNT(*) AS n, COALESCE(SUM(stake_kobo), 0) AS staked, COALESCE(SUM(potential_win_kobo), 0) AS liability FROM bets WHERE status = 'open'"),
    query("SELECT potential_win_kobo, selections FROM bets WHERE status = 'open' ORDER BY placed_at DESC LIMIT 2000"),
    query("SELECT kind, status, COUNT(*) AS n, COALESCE(SUM(amount_kobo), 0) AS total FROM payments WHERE NOT (kind = 'deposit' AND status = 'pending' AND method IS NULL) GROUP BY kind, status"),
    query("SELECT event_id, label, at FROM closed_events ORDER BY at DESC"),
    betFigures(now - DAY),
    betFigures(now - 7 * DAY),
    betFigures(0),
    feedStatus(),
    getMethodSettings(),
  ]);

  // where the open risk sits: the most the house could pay per match
  const exposure = new Map<string, { eventId: string; label: string; startTime: number; bets: number; liability: number }>();
  for (const row of openBets.rows) {
    for (const s of selectionsOf(row)) {
      if (s.result && s.result !== "pending") continue;
      const item = exposure.get(s.eventId) ?? {
        eventId: s.eventId,
        label: `${s.home} v ${s.away}`,
        startTime: s.startTime,
        bets: 0,
        liability: 0,
      };
      item.bets += 1;
      item.liability += money(row.potential_win_kobo);
      exposure.set(s.eventId, item);
    }
  }
  const pay = (kind: string, status: string) => {
    const row = payments.rows.find((r) => r.kind === kind && r.status === status);
    return { count: Number(row?.n ?? 0), total: money(row?.total) };
  };

  return {
    paymentsMode: paymentsMode(),
    email: emailStatus(),
    demoCredits: demoCredits(),
    // accounts that were given play money, and what they still hold
    demo: { accounts: Number(users.rows[0].demo), held: money(users.rows[0].demo_held) },
    odds,
    users: {
      total: Number(users.rows[0].n),
      newToday: Number(users.rows[0].new_today),
      blocked: Number(users.rows[0].blocked),
      balances: money(users.rows[0].balances),
      freebets: money(users.rows[0].freebets),
    },
    open: { bets: Number(open.rows[0].n), staked: money(open.rows[0].staked), liability: money(open.rows[0].liability) },
    today,
    week,
    allTime,
    deposits: pay("deposit", "successful"),
    withdrawals: pay("withdrawal", "successful"),
    pendingWithdrawals: pay("withdrawal", "pending"),
    depositsToReview: pay("deposit", "pending"),
    /** how many deposit and withdrawal methods customers can use */
    methodsOn: { deposit: MANUAL_METHODS.filter((m) => methods[m].enabled).length, withdraw: Object.values(methods.withdraw).filter(Boolean).length },
    exposure: [...exposure.values()].sort((a, b) => b.liability - a.liability).slice(0, 12),
    closedEvents: closed.rows.map((r) => ({ eventId: r.event_id as string, label: r.label as string, at: Number(r.at) })),
  };
}

const userFromRow = (u: Row) => ({
  id: u.id as string,
  name: u.name as string,
  phone: u.phone as string,
  balance: money(u.balance_kobo),
  freebet: money(u.freebet_kobo),
  email: (u.email ?? null) as string | null,
  emailVerified: Boolean(u.email_verified),
  blocked: Boolean(u.blocked),
  demoFunded: Boolean(u.demo_funded),
  createdAt: Number(u.created_at),
  bets: Number(u.bets ?? 0),
  staked: money(u.staked),
  paid: money(u.paid),
});

const USER_COLUMNS = `u.id, u.name, u.phone, u.email, u.email_verified, u.balance_kobo, u.freebet_kobo, u.blocked, u.demo_funded, u.created_at,
  (SELECT COUNT(*) FROM bets b WHERE b.user_id = u.id) AS bets,
  (SELECT COALESCE(SUM(b.stake_kobo) FILTER (WHERE NOT b.freebet), 0) FROM bets b WHERE b.user_id = u.id) AS staked,
  (SELECT COALESCE(SUM(b.payout_kobo), 0) FROM bets b WHERE b.user_id = u.id) AS paid`;

export async function listUsers(search: string) {
  const text = search.trim().toLowerCase().slice(0, 60);
  // 0803… and +234803… are the same number: match on the digits after the prefix
  const digits = text.replace(/\D/g, "").replace(/^(234|0+)/, "");
  const rows = await query(
    `SELECT ${USER_COLUMNS} FROM users u
     WHERE $1 = '' OR LOWER(u.name) LIKE $2 OR ($3 <> '' AND u.phone LIKE $4)
     ORDER BY u.created_at DESC LIMIT 50`,
    [text, `%${text}%`, digits, `%${digits}%`],
  );
  return rows.rows.map(userFromRow);
}

const betFromRow = (b: Row) => ({
  id: b.id as string,
  userId: b.user_id as string,
  userName: (b.user_name ?? "") as string,
  userPhone: (b.user_phone ?? "") as string,
  placedAt: Number(b.placed_at),
  stake: money(b.stake_kobo),
  totalOdds: Number(b.total_odds),
  potentialWin: money(b.potential_win_kobo),
  status: b.status as string,
  freebet: Boolean(b.freebet),
  payout: money(b.payout_kobo),
  selections: selectionsOf(b).map((s) => ({
    eventId: s.eventId,
    match: `${s.home} v ${s.away}`,
    pick: `${s.marketName}: ${s.selectionLabel}`,
    odds: s.odds,
    result: s.result ?? "pending",
  })),
});

const paymentFromRow = (p: Row) => ({
  id: p.id as string,
  userId: p.user_id as string,
  userName: (p.user_name ?? "") as string,
  userPhone: (p.user_phone ?? "") as string,
  kind: p.kind as string,
  amount: money(p.amount_kobo),
  status: p.status as string,
  bank: p.bank_name ? `${p.bank_name} ••${p.account_last4 ?? ""} ${p.account_name ?? ""}`.trim() : "",
  /** bank transfer, wire transfer or crypto: paid outside the site and approved by staff */
  method: p.method ? (METHOD_LABEL[p.method as ManualMethod] ?? String(p.method)) : "",
  reference: (p.reference ?? "") as string,
  /** the customer has held demo credits: check where the balance came from before paying out */
  demoFunded: Boolean(p.user_demo),
  createdAt: Number(p.created_at),
});

const STATUSES = ["open", "won", "lost", "void", "cashout"];

export async function listBets(status: string) {
  const filter = STATUSES.includes(status) ? status : "";
  const rows = await query(
    `SELECT b.*, u.name AS user_name, u.phone AS user_phone FROM bets b JOIN users u ON u.id = b.user_id
     WHERE $1 = '' OR b.status = $1 ORDER BY b.placed_at DESC LIMIT 100`,
    [filter],
  );
  return rows.rows.map(betFromRow);
}

export async function listPayments(kind: string) {
  const filter = kind === "deposit" || kind === "withdrawal" ? kind : "";
  // "review": bank, wire and crypto deposits and withdrawals that staff have not dealt with yet
  const rows = await query(
    `SELECT p.*, u.name AS user_name, u.phone AS user_phone, u.demo_funded AS user_demo FROM payments p JOIN users u ON u.id = p.user_id
     WHERE ($2::boolean AND p.method IS NOT NULL AND p.status = 'pending') OR (NOT $2::boolean AND ($1 = '' OR p.kind = $1))
     ORDER BY p.created_at DESC LIMIT 100`,
    [filter, kind === "review"],
  );
  return rows.rows.map(paymentFromRow);
}

export async function userDetail(userId: string) {
  const [user, bets, txns, payments] = await Promise.all([
    query(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`, [userId]),
    query("SELECT * FROM bets WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 50", [userId]),
    query("SELECT * FROM transactions WHERE user_id = $1 ORDER BY id DESC LIMIT 50", [userId]),
    query("SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [userId]),
  ]);
  if (!user.rows[0]) throw new ApiError(404, "No such user.");
  return {
    user: userFromRow(user.rows[0]),
    bets: bets.rows.map(betFromRow),
    txns: txns.rows.map((t) => ({
      id: String(t.id),
      at: Number(t.at),
      type: t.type as string,
      amount: money(t.amount_kobo),
      note: t.note as string,
    })),
    payments: payments.rows.map(paymentFromRow),
  };
}

export async function auditLog() {
  const rows = await query(
    `SELECT l.*, u.name AS admin_name FROM admin_log l LEFT JOIN users u ON u.id = l.admin_id ORDER BY l.id DESC LIMIT 100`,
  );
  return rows.rows.map((l) => ({
    id: String(l.id),
    at: Number(l.at),
    admin: (l.admin_name ?? l.admin_id) as string,
    action: l.action as string,
    target: l.target as string,
    detail: l.detail as string,
  }));
}

/* ---------- actions ---------- */

/** Suspend or restore an account. A suspended user is signed out and cannot log in or bet. */
export async function setBlocked(adminId: string, userId: string, blocked: boolean) {
  if (userId === adminId) throw new ApiError(400, "You cannot suspend your own account.");
  await transaction(async (q) => {
    const res = await q("UPDATE users SET blocked = $1 WHERE id = $2 RETURNING phone", [blocked, userId]);
    if (!res.rows[0]) throw new ApiError(404, "No such user.");
    if (blocked) await q("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await log(q, adminId, blocked ? "suspend user" : "restore user", res.rows[0].phone);
  });
  await notifyCustomer(userId, "account", () =>
    blocked
      ? {
          subject: "Your ESBet account has been suspended",
          lines: [
            "Your ESBet account has been suspended, so you cannot log in or place bets for now. Your balance is safe.",
            "If you think this is a mistake, or want to know more, reply to this email.",
          ],
        }
      : {
          subject: "Your ESBet account is active again",
          lines: ["Your ESBet account has been restored. You can log in and bet as normal."],
          action: link("Log in", "/"),
        },
  );
}

/**
 * Set a customer's email and mark it verified, for someone who cannot log in to do it
 * themselves. Staff must have confirmed the customer's identity first: whoever
 * controls this address can reset the account's password.
 */
export async function setEmail(adminId: string, userId: string, input: unknown) {
  const email = String(input ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new ApiError(400, "Enter a valid email address.");
  await transaction(async (q) => {
    const user = (await q("SELECT phone FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(404, "No such user.");
    const taken = await q("SELECT 1 FROM users WHERE LOWER(email) = $1 AND email_verified AND id <> $2", [email, userId]);
    if (taken.rows.length > 0) throw new ApiError(409, "Another account already uses this email address.");
    await q("UPDATE users SET email = $1, email_verified = TRUE WHERE id = $2", [email, userId]);
    await log(q, adminId, "set email", user.phone, email);
  });
}

/** Check the name, phone and email staff typed for a customer. An empty email means none. */
function customerFields(input: unknown) {
  const body = (input ?? {}) as Record<string, unknown>;
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const phone = normalizePhone(body.phone);
  const email = String(body.email ?? "").trim().toLowerCase();
  if (name.length < 2 || name.length > 60) throw new ApiError(400, "Enter the customer's name.");
  if (!phone) throw new ApiError(400, "Enter the mobile number with its country code, like +1 202 555 0123.");
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120)) throw new ApiError(400, "Enter a valid email address, or leave it empty.");
  return { name, phone, email };
}

function checkPassword(input: unknown) {
  const password = String(input ?? "");
  if (password.length < 8 || password.length > 200) throw new ApiError(400, "The password must be at least 8 characters.");
  return password;
}

/** Another account must not already use this phone number, or this email as its verified address. */
async function assertFree(q: Query, phone: string, email: string, exceptId: string) {
  if ((await q("SELECT 1 FROM users WHERE phone = $1 AND id <> $2", [phone, exceptId])).rows.length > 0) {
    throw new ApiError(409, "Another account already uses this mobile number.");
  }
  if (email && (await q("SELECT 1 FROM users WHERE LOWER(email) = $1 AND email_verified AND id <> $2", [email, exceptId])).rows.length > 0) {
    throw new ApiError(409, "Another account already uses this email address.");
  }
}

/** Open an account for a customer. They log in with the mobile number and the password set here. */
export async function createUser(adminId: string, input: unknown) {
  const { name, phone, email } = customerFields(input);
  const passwordHash = await hashPassword(checkPassword((input as Record<string, unknown> | null)?.password));
  const id = randomUUID();
  await transaction(async (q) => {
    await assertFree(q, phone, email, id);
    await q(
      "INSERT INTO users (id, phone, name, email, email_verified, password_hash, balance_kobo, created_at, ref_code) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8)",
      [id, phone, name, email || null, Boolean(email), passwordHash, Date.now(), newRefCode()],
    );
    await log(q, adminId, "create user", phone, name);
  });
  await notifyCustomer(id, "welcome", () => ({
    subject: "Welcome to ESBet",
    lines: [
      "An ESBet account has been opened for you.",
      `Log in with your mobile number, ${phone}, and the password our team gave you. Please change the password after your first login.`,
      "Deposit by bank transfer, wire transfer or crypto from your wallet, then pick your matches: football, basketball, boxing and MMA.",
    ],
    action: link("Log in", "/"),
  }));
  return { id };
}

/**
 * Change a customer's name, mobile number or email. An email set by staff is marked
 * verified: whoever controls that address can reset the account's password.
 */
export async function updateUser(adminId: string, userId: string, input: unknown) {
  const { name, phone, email } = customerFields(input);
  await transaction(async (q) => {
    const user = (await q("SELECT phone, name, email, email_verified FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(404, "No such user.");
    await assertFree(q, phone, email, userId);
    const sameEmail = String(user.email ?? "").toLowerCase() === email;
    await q("UPDATE users SET name = $1, phone = $2, email = $3, email_verified = $4 WHERE id = $5", [
      name,
      phone,
      email || null,
      sameEmail ? Boolean(user.email_verified) : Boolean(email),
      userId,
    ]);
    const changes = [
      user.name !== name ? `name: ${user.name} to ${name}` : "",
      user.phone !== phone ? `phone: ${user.phone} to ${phone}` : "",
      sameEmail ? "" : `email: ${user.email ?? "none"} to ${email || "none"}`,
    ].filter(Boolean);
    await log(q, adminId, "edit user", phone, changes.join("; ") || "no changes");
  });
}

/** Give a customer a new password. Every device they are logged in on is signed out. */
export async function setUserPassword(adminId: string, userId: string, input: unknown) {
  const passwordHash = await hashPassword(checkPassword(input));
  await transaction(async (q) => {
    const res = await q("UPDATE users SET password_hash = $1, failed_logins = 0, locked_until = 0 WHERE id = $2 RETURNING phone", [passwordHash, userId]);
    if (!res.rows[0]) throw new ApiError(404, "No such user.");
    await q("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await log(q, adminId, "reset password", res.rows[0].phone);
  });
  await notifyCustomer(userId, "always", () => ({
    subject: "Your ESBet password was changed",
    lines: [
      "Our support team set a new password for your ESBet account, and every device was signed out. Log in with the new password they gave you, then change it.",
      "If you did not ask for this, reply to this email straight away.",
    ],
    action: link("Log in", "/"),
  }));
}

/**
 * Delete an account with its bets and transactions. Refused when real money is involved:
 * an account with an approved deposit or paid withdrawal, an open bet or a payment waiting
 * must be kept for the records. Suspend those instead.
 */
export async function deleteUser(adminId: string, userId: string) {
  if (userId === adminId) throw new ApiError(400, "You cannot delete your own account.");
  await transaction(async (q) => {
    const user = (await q("SELECT phone, name FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(404, "No such user.");
    if (isAdminPhone(user.phone)) throw new ApiError(400, "This is a staff account. Remove its number from ADMIN_PHONES first.");
    const open = await q("SELECT COUNT(*) AS n FROM bets WHERE user_id = $1 AND status = 'open'", [userId]);
    if (Number(open.rows[0].n) > 0) throw new ApiError(409, "This customer has open bets. Void them or wait for them to settle, or suspend the account instead.");
    const pay = await q(
      "SELECT COUNT(*) FILTER (WHERE status = 'pending' AND (method IS NOT NULL OR kind = 'withdrawal')) AS waiting, COUNT(*) FILTER (WHERE status = 'successful') AS done FROM payments WHERE user_id = $1",
      [userId],
    );
    if (Number(pay.rows[0].waiting) > 0) throw new ApiError(409, "This customer has a payment waiting. Deal with it first.");
    if (Number(pay.rows[0].done) > 0) {
      throw new ApiError(409, "This customer has deposited or withdrawn real money, so the account must be kept for your records. Suspend it instead.");
    }
    await q("UPDATE users SET referred_by = NULL WHERE referred_by = $1", [userId]);
    await q("DELETE FROM users WHERE id = $1", [userId]);
    await log(q, adminId, "delete user", user.phone, user.name);
  });
}

/** Staff: change the casino settings (enabled, house edge, bet limits). */
export async function saveCasino(adminId: string, input: unknown) {
  const next = await saveCasinoSettings(input);
  await log(query, adminId, "set casino", "casino", `${next.enabled ? "on" : "off"}, edge ${next.houseEdgePct}%, bets $${next.minBet}–$${next.maxBet}`);
  return next;
}

/** Staff: change the Whot settings (enabled, house edge, bet limits). */
export async function saveWhot(adminId: string, input: unknown) {
  const next = await saveWhotSettings(input);
  await log(query, adminId, "set whot", "whot", `${next.enabled ? "on" : "off"}, edge ${next.houseEdgePct}%, bets $${next.minBet}–$${next.maxBet}`);
  return next;
}

/** Staff: change the virtual racing settings (enabled, margin, field size, bet limits). */
export async function saveRacing(adminId: string, input: unknown) {
  const next = await saveRacingSettings(input);
  await log(query, adminId, "set racing", "racing", `${next.enabled ? "on" : "off"}, margin ${next.marginPct}%, ${next.field} runners, bets $${next.minBet}–$${next.maxBet}`);
  return next;
}

/** Send a test email to check the mail settings. Reports the mail server's answer when it refuses. */
export async function testEmail(adminId: string, input: unknown) {
  const to = String(input ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to) || to.length > 120) throw new ApiError(400, "Enter the email address to send the test to.");
  const result = await sendTestEmail(to);
  await log(query, adminId, "test email", to, result.ok ? "sent" : `failed: ${result.error}`);
  if (!result.ok) throw new ApiError(502, `The email was not sent. ${result.error}`);
}

/** Staff: find which Telegram chats have messaged the bot, so alerts can reach them. */
export async function detectTelegramChats(adminId: string) {
  if (!telegramOn()) throw new ApiError(400, "Telegram is not set up. Add TELEGRAM_BOT_TOKEN in cPanel, then restart the app.");
  let chats;
  try {
    chats = await discoverChats();
  } catch (err) {
    throw new ApiError(502, `Telegram did not answer. ${err instanceof Error ? err.message : "Try again."}`);
  }
  await log(query, adminId, "detect telegram", "telegram", `${chats.length} chat(s)`);
  if (chats.length === 0) {
    throw new ApiError(400, "No chat found yet. In Telegram, send your bot a message (say “hi”), then press Detect again.");
  }
  return { chats: chats.map((c) => c.name) };
}

/** Staff: send a test message to the connected Telegram chats. */
export async function testTelegram(adminId: string) {
  if (!telegramOn()) throw new ApiError(400, "Telegram is not set up. Add TELEGRAM_BOT_TOKEN in cPanel, then restart the app.");
  if ((await telegramChatCount()) === 0) {
    throw new ApiError(400, "No Telegram chat connected. Message your bot, then press Detect my chat.");
  }
  const ok = await sendTelegram(telegramText("✅ ESBet test", ["Telegram alerts are working. You'll get staff alerts and the live feed here."]));
  await log(query, adminId, "test telegram", "telegram", ok ? "sent" : "failed");
  if (!ok) throw new ApiError(502, "Telegram did not accept the message. Check the chat is still open with the bot.");
}

/** Counts shown beside the menu: payments waiting for staff. */
export async function badges() {
  const row = (await query("SELECT COUNT(*) AS n FROM payments WHERE method IS NOT NULL AND status = 'pending'")).rows[0];
  return { payments: Number(row?.n ?? 0) };
}

/** Credit or debit a balance by hand, with a reason the customer sees in their transactions. */
export async function adjustBalance(adminId: string, userId: string, amount: unknown, note: unknown) {
  const value = Number(amount);
  const reason = String(note ?? "").trim().slice(0, 120);
  if (!Number.isInteger(value) || value === 0 || Math.abs(value) > MAX_ADJUSTMENT) {
    throw new ApiError(400, `Enter a whole amount up to $${MAX_ADJUSTMENT.toLocaleString("en-US")}, negative to debit.`);
  }
  if (reason.length < 3) throw new ApiError(400, "Give a reason for the adjustment.");
  await transaction(async (q) => {
    const user = (await q("SELECT phone, balance_kobo FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(404, "No such user.");
    if (Number(user.balance_kobo) + value * 100 < 0) throw new ApiError(400, "The balance cannot go below zero.");
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [value * 100, userId]);
    await addTransaction(q, userId, "adjustment", value * 100, `Adjustment: ${reason}`);
    await log(q, adminId, "adjust balance", user.phone, `$${value.toLocaleString("en-US")} — ${reason}`);
  });
  await notifyCustomer(userId, "account", () => ({
    subject: value > 0 ? `${dollars(value)} has been added to your balance` : `${dollars(-value)} has been taken from your balance`,
    lines: [`We ${value > 0 ? `added ${dollars(value)} to` : `took ${dollars(-value)} from`} your ESBet balance. Reason: ${reason}.`, "Questions? Reply to this email."],
    action: link("Open your wallet", "/wallet"),
  }));
}

/** Cancel an open bet and return the stake. Settled bets cannot be voided. */
export async function voidBet(adminId: string, betId: string) {
  const owner = (await query("SELECT user_id FROM bets WHERE id = $1", [betId])).rows[0];
  if (!owner) throw new ApiError(404, "No such bet.");
  await transaction(async (q) => {
    // same lock order as settlement: the account first, then its bets
    await q("SELECT id FROM users WHERE id = $1 FOR UPDATE", [owner.user_id]);
    const bet = (await q("SELECT * FROM bets WHERE id = $1", [betId])).rows[0];
    if (!bet || bet.status !== "open") throw new ApiError(409, "Only open bets can be voided.");
    const selections = selectionsOf(bet).map((s) => (s.result && s.result !== "pending" ? s : { ...s, result: "void" as const }));
    // a free bet's stake goes back to the free bet balance, and nothing is paid in cash
    await q(
      `UPDATE bets SET status = 'void', payout_kobo = ${bet.freebet ? "0" : "stake_kobo"}, settled_at = $1, selections = $2::jsonb WHERE id = $3`,
      [Date.now(), JSON.stringify(selections), betId],
    );
    await q(`UPDATE users SET ${bet.freebet ? "freebet_kobo = freebet_kobo" : "balance_kobo = balance_kobo"} + $1 WHERE id = $2`, [
      bet.stake_kobo,
      owner.user_id,
    ]);
    await addTransaction(q, owner.user_id, "refund", Number(bet.stake_kobo), `${bet.freebet ? "Free bet" : "Bet"} ${betId} void`, bet.freebet ? "freebet" : "cash");
    await log(q, adminId, "void bet", betId, `stake $${money(bet.stake_kobo).toLocaleString("en-US")} returned`);
  });
}

/** Stop or resume betting on one match. Open bets on a closed match still settle normally. */
export async function setEventClosed(adminId: string, eventId: string, closed: boolean) {
  if (closed) {
    const ev = await getEvent(eventId, Date.now());
    if (!ev) throw new ApiError(404, "No such match.");
    await query("INSERT INTO closed_events (event_id, label, at) VALUES ($1, $2, $3) ON CONFLICT (event_id) DO NOTHING", [
      eventId,
      `${ev.home} v ${ev.away}`,
      Date.now(),
    ]);
  } else {
    await query("DELETE FROM closed_events WHERE event_id = $1", [eventId]);
  }
  forgetClosedEvents();
  await log(query, adminId, closed ? "close match" : "reopen match", eventId);
}

/**
 * Settle finished bets for every customer. Bets normally settle when their owner
 * next opens the site; this pays out customers who have not come back yet.
 */
export async function settleAll(adminId: string) {
  const users = await query("SELECT DISTINCT user_id FROM bets WHERE status = 'open' LIMIT 300");
  for (const row of users.rows) await settleOpenBets(row.user_id);
  const left = await query("SELECT COUNT(*) AS n FROM bets WHERE status = 'open'");
  await log(query, adminId, "settle all", `${users.rows.length} accounts`);
  return { accounts: users.rows.length, stillOpen: Number(left.rows[0].n) };
}

/**
 * Going from play money to real money: empty every account that was given demo credits.
 * Their balance and free bets go to zero, their open bets are cancelled without a refund and
 * any withdrawal they have waiting is cancelled. Accounts that also made a real deposit are
 * left untouched, because their balance mixes real and play money: adjust those by hand.
 */
export async function clearDemoBalances(adminId: string) {
  if (demoCredits()) throw new ApiError(409, "Demo credits are still switched on. Turn them off first.");
  return transaction(async (q) => {
    const now = Date.now();
    const DEMO_ONLY = "demo_funded AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.user_id = users.id AND p.kind = 'deposit' AND p.status = 'successful')";
    const locked = await q(`SELECT id FROM users WHERE ${DEMO_ONLY} FOR UPDATE`);
    const ids = locked.rows.map((r) => r.id as string);
    const skipped = await q("SELECT COUNT(*) AS n FROM users WHERE demo_funded");
    const mixed = Number(skipped.rows[0].n) - ids.length;
    if (ids.length === 0) return { accounts: 0, bets: 0, removed: 0, mixed };

    const bets = await q("UPDATE bets SET status = 'void', payout_kobo = 0, settled_at = $1 WHERE status = 'open' AND user_id = ANY($2) RETURNING id", [now, ids]);
    await q("UPDATE payments SET status = 'failed', updated_at = $1 WHERE status = 'pending' AND user_id = ANY($2)", [now, ids]);
    const total = await q("SELECT COALESCE(SUM(balance_kobo + freebet_kobo), 0) AS held FROM users WHERE id = ANY($1)", [ids]);
    await q(
      "INSERT INTO transactions (user_id, at, type, amount_kobo, note) SELECT id, $1, 'adjustment', -balance_kobo, 'Demo credits removed' FROM users WHERE id = ANY($2) AND balance_kobo > 0",
      [now, ids],
    );
    // first_deposit_at is cleared so a first real deposit still earns the welcome bonus
    await q("UPDATE users SET balance_kobo = 0, freebet_kobo = 0, demo_funded = FALSE, first_deposit_at = NULL WHERE id = ANY($1)", [ids]);
    const result = { accounts: ids.length, bets: bets.rows.length, removed: money(total.rows[0].held), mixed };
    await log(q, adminId, "remove demo balances", `${ids.length} accounts`, `$${result.removed.toLocaleString("en-US")} removed, ${result.bets} open bets cancelled, ${mixed} accounts with real deposits left alone`);
    return result;
  });
}
