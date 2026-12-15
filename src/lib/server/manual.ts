import "server-only";

/**
 * Payments made outside the site and handled by staff.
 *
 * Deposits (bank transfer, wire transfer, crypto): staff enter the paying-in details for
 * each method in the back office. A customer picks a method, pays, and submits a request
 * with their transfer reference. Nothing is credited until staff approve the request.
 *
 * Withdrawals (bank transfer, crypto): the customer gives their payout details and the
 * amount leaves their balance at once. Staff send the money and mark the request paid,
 * or reject it, which returns the amount.
 */
import { randomUUID } from "node:crypto";
import { addTransaction, onDeposit } from "./account";
import { ApiError } from "./auth";
import { query, transaction } from "./db";
import { emailMode } from "./email";
import { customerLabel, link, money, notifyCustomer, notifyStaff } from "./notify";
import { PAYMENT_LIMITS } from "./payments";

export const MANUAL_METHODS = ["bank", "wire", "crypto"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export const METHOD_LABEL: Record<ManualMethod, string> = {
  bank: "Bank transfer",
  wire: "Wire transfer",
  crypto: "Crypto",
};

export const WITHDRAW_METHODS = ["bank", "crypto"] as const;
export type WithdrawMethod = (typeof WITHDRAW_METHODS)[number];

export type MethodSettings = Record<ManualMethod, { enabled: boolean; instructions: string; /** a picture such as a QR code, as a data URL; "" for none */ image: string }> & {
  /** which methods customers can withdraw by */
  withdraw: Record<WithdrawMethod, boolean>;
};

const SETTINGS_KEY = "pay:manual";
const MAX_INSTRUCTIONS = 1200;
/** The back office shrinks pictures before sending them, so a QR code is far below this. */
const MAX_IMAGE = 400_000;
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const MAX_PENDING = 3;
/** The most staff can credit on one request: the amount received can differ from the amount asked. */
const MAX_APPROVE = 50_000;

const isMethod = (value: unknown): value is ManualMethod => MANUAL_METHODS.includes(value as ManualMethod);
const dollars = (kobo: unknown) => Number(kobo ?? 0) / 100;

export async function getMethodSettings(): Promise<MethodSettings> {
  const row = (await query("SELECT info FROM feed_sync WHERE key = $1", [SETTINGS_KEY])).rows[0];
  let saved: Partial<MethodSettings> = {};
  try {
    saved = row?.info ? JSON.parse(row.info) : {};
  } catch {}
  const out = { withdraw: { bank: saved.withdraw?.bank === true, crypto: saved.withdraw?.crypto === true } } as MethodSettings;
  for (const m of MANUAL_METHODS) {
    const image = saved[m]?.image;
    out[m] = {
      enabled: Boolean(saved[m]?.enabled),
      instructions: String(saved[m]?.instructions ?? ""),
      image: typeof image === "string" && IMAGE.test(image) ? image : "",
    };
  }
  return out;
}

/** Staff: set the paying-in details customers see, and switch each method on or off. */
export async function saveMethodSettings(adminId: string, input: unknown) {
  const body = (input ?? {}) as Record<string, { enabled?: unknown; instructions?: unknown; image?: unknown } | undefined>;
  const wd = ((input ?? {}) as { withdraw?: Record<string, unknown> }).withdraw ?? {};
  const next = { withdraw: { bank: wd.bank === true, crypto: wd.crypto === true } } as MethodSettings;
  for (const m of MANUAL_METHODS) {
    const instructions = String(body[m]?.instructions ?? "").trim();
    const enabled = body[m]?.enabled === true;
    if (instructions.length > MAX_INSTRUCTIONS) {
      throw new ApiError(400, `${METHOD_LABEL[m]}: keep the details under ${MAX_INSTRUCTIONS} characters.`);
    }
    if (enabled && instructions.length < 10) {
      throw new ApiError(400, `${METHOD_LABEL[m]}: enter the payment details before switching it on.`);
    }
    const image = typeof body[m]?.image === "string" ? (body[m]?.image as string) : "";
    if (image && (image.length > MAX_IMAGE || !IMAGE.test(image))) {
      throw new ApiError(400, `${METHOD_LABEL[m]}: the picture must be a PNG or JPG. Crop it to just the QR code and try again.`);
    }
    next[m] = { enabled, instructions, image };
  }
  const now = Date.now();
  await query(
    "INSERT INTO feed_sync (key, fetched_at, info) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET info = EXCLUDED.info, fetched_at = EXCLUDED.fetched_at",
    [SETTINGS_KEY, now, JSON.stringify(next)],
  );
  // the log records that details changed, not the account numbers themselves
  await query("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [
    now,
    adminId,
    "set deposit methods",
    "deposit methods",
    `Deposits: ${MANUAL_METHODS.map((m) => `${METHOD_LABEL[m]} ${next[m].enabled ? "on" : "off"}${next[m].image ? " with picture" : ""}`).join(", ")}. Withdrawals: ${WITHDRAW_METHODS.map((m) => `${METHOD_LABEL[m]} ${next.withdraw[m] ? "on" : "off"}`).join(", ")}`,
  ]);
}

/** What a customer sees: the methods that are switched on, and their own recent requests. */
export async function depositOptions(userId: string) {
  const settings = await getMethodSettings();
  const requests = await query(
    "SELECT id, kind, method, amount_kobo, status, created_at FROM payments WHERE user_id = $1 AND method IS NOT NULL ORDER BY created_at DESC LIMIT 6",
    [userId],
  );
  return {
    limits: { min: PAYMENT_LIMITS.minDeposit, max: PAYMENT_LIMITS.maxDeposit },
    methods: MANUAL_METHODS.filter((m) => settings[m].enabled).map((m) => ({
      id: m,
      name: METHOD_LABEL[m],
      instructions: settings[m].instructions,
      image: settings[m].image,
    })),
    withdraw: {
      min: PAYMENT_LIMITS.minWithdrawal,
      max: PAYMENT_LIMITS.maxWithdrawal,
      methods: WITHDRAW_METHODS.filter((m) => settings.withdraw[m]).map((m) => ({ id: m, name: METHOD_LABEL[m] })),
    },
    requests: requests.rows.map((r) => ({
      id: r.id as string,
      kind: r.kind as string,
      method: METHOD_LABEL[r.method as ManualMethod] ?? String(r.method),
      amount: dollars(r.amount_kobo),
      status: r.status as string,
      createdAt: Number(r.created_at),
    })),
  };
}

/** A customer says they have paid. Creates a pending deposit for staff to check. */
export async function requestDeposit(userId: string, input: { method?: unknown; amount?: unknown; reference?: unknown }) {
  if (!isMethod(input.method)) throw new ApiError(400, "Choose a payment method.", { field: "method" });
  const method = input.method;
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount < PAYMENT_LIMITS.minDeposit || amount > PAYMENT_LIMITS.maxDeposit) {
    throw new ApiError(
      400,
      `Enter a whole amount between $${PAYMENT_LIMITS.minDeposit} and $${PAYMENT_LIMITS.maxDeposit.toLocaleString("en-US")}.`,
      { field: "amount" },
    );
  }
  const reference = String(input.reference ?? "").replace(/\s+/g, " ").trim();
  if (reference.length < 3 || reference.length > 120) {
    throw new ApiError(
      400,
      method === "crypto" ? "Enter the transaction hash (TxID) of your payment." : "Enter the sender name or reference on your transfer.",
      { field: "reference" },
    );
  }
  if (!(await getMethodSettings())[method].enabled) {
    throw new ApiError(409, `${METHOD_LABEL[method]} is not available right now.`, { field: "method" });
  }

  const id = `ESM${randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`;
  await transaction(async (q) => {
    const user = (await q("SELECT blocked FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(401, "Log in to continue.");
    const pending = await q(
      "SELECT COUNT(*) AS n FROM payments WHERE user_id = $1 AND kind = 'deposit' AND method IS NOT NULL AND status = 'pending'",
      [userId],
    );
    if (Number(pending.rows[0].n) >= MAX_PENDING) {
      throw new ApiError(409, "You already have deposits waiting to be checked. We will credit them once the money arrives.");
    }
    const now = Date.now();
    await q(
      "INSERT INTO payments (id, user_id, kind, amount_kobo, status, method, reference, created_at, updated_at) VALUES ($1, $2, 'deposit', $3, 'pending', $4, $5, $6, $6)",
      [id, userId, amount * 100, method, reference, now],
    );
  });
  await notifyStaff("deposit", async () => ({
    subject: `Deposit to check: ${money(amount)} by ${METHOD_LABEL[method].toLowerCase()}`,
    lines: [
      `${await customerLabel(userId)} says they have sent ${money(amount)} by ${METHOD_LABEL[method].toLowerCase()}.`,
      `${method === "crypto" ? "Transaction hash" : "Sender or reference"}: ${reference}`,
      "Check that the money has arrived before approving: approving credits their balance straight away.",
    ],
    action: link("Review deposits", "/admin#payments"),
  }));
  await notifyCustomer(userId, "payments", () => ({
    subject: `We received your ${money(amount)} deposit request`,
    lines: [
      `Thanks. We have your request for a ${money(amount)} deposit by ${METHOD_LABEL[method].toLowerCase()} (reference: ${reference}).`,
      "We will credit your balance as soon as we confirm the payment has arrived, and email you when it is done.",
    ],
    action: link("Open your wallet", "/wallet"),
  }));
  return id;
}

/**
 * Staff: approve a deposit once the money has arrived, or reject it. `received` is the
 * amount that actually arrived, when it differs from what the customer asked for.
 */
export async function reviewDeposit(adminId: string, paymentId: string, approve: boolean, received?: unknown) {
  const outcome = await transaction(async (q) => {
    const payment = (await q("SELECT * FROM payments WHERE id = $1 AND kind = 'deposit' AND method IS NOT NULL FOR UPDATE", [paymentId])).rows[0];
    if (!payment) throw new ApiError(404, "No such deposit request.");
    if (payment.status !== "pending") throw new ApiError(409, "This request has already been dealt with.");
    const label = METHOD_LABEL[payment.method as ManualMethod] ?? "Manual";
    const user = (await q("SELECT phone FROM users WHERE id = $1", [payment.user_id])).rows[0];
    const now = Date.now();
    const record = (action: string, detail: string) =>
      q("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [now, adminId, action, paymentId, detail]);

    if (!approve) {
      await q("UPDATE payments SET status = 'failed', updated_at = $1 WHERE id = $2", [now, paymentId]);
      await record("reject deposit", `${label}, $${dollars(payment.amount_kobo).toLocaleString("en-US")}, ${user?.phone ?? ""}`);
      return { userId: payment.user_id as string, label, amount: dollars(payment.amount_kobo), approved: false };
    }

    let kobo = Number(payment.amount_kobo);
    if (received !== undefined && received !== null && received !== "") {
      const amount = Number(received);
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_APPROVE || Math.round(amount * 100) !== amount * 100) {
        throw new ApiError(400, `Enter the amount received, up to $${MAX_APPROVE.toLocaleString("en-US")}.`);
      }
      kobo = Math.round(amount * 100);
    }
    await q("UPDATE payments SET status = 'successful', amount_kobo = $1, updated_at = $2 WHERE id = $3", [kobo, now, paymentId]);
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [kobo, payment.user_id]);
    await addTransaction(q, payment.user_id, "deposit", kobo, `${label} deposit`);
    await onDeposit(q, payment.user_id, kobo);
    await record("approve deposit", `${label}, $${dollars(kobo).toLocaleString("en-US")}, ${user?.phone ?? ""}`);
    return { userId: payment.user_id as string, label, amount: dollars(kobo), approved: true };
  });
  await notifyCustomer(outcome.userId, "payments", () =>
    outcome.approved
      ? {
          subject: `${money(outcome.amount)} has been added to your balance`,
          lines: [`Your ${outcome.label.toLowerCase()} deposit has arrived and ${money(outcome.amount)} is now in your ESBet balance.`, "Good luck!"],
          action: link("Start betting", "/"),
        }
      : {
          subject: "Your deposit request was not approved",
          lines: [
            `We could not match your ${money(outcome.amount)} ${outcome.label.toLowerCase()} deposit request to a payment we received, so nothing was added to your balance.`,
            "If you did send the money, reply to this email with your payment receipt and we will look into it.",
          ],
          action: link("Open your wallet", "/wallet"),
        },
  );
}

/* ---------- withdrawals ---------- */

const clean = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Check the payout details a customer typed and lay them out for staff. */
function payoutDetails(method: WithdrawMethod, input: Record<string, unknown>) {
  if (method === "bank") {
    const accountName = clean(input.accountName, 80);
    const bankName = clean(input.bankName, 80);
    const accountNumber = clean(input.accountNumber, 40).replace(/[\s-]/g, "").toUpperCase();
    const extra = clean(input.extra, 80);
    if (accountName.length < 3) throw new ApiError(400, "Enter the name on the account.", { field: "accountName" });
    if (bankName.length < 2) throw new ApiError(400, "Enter the name of your bank.", { field: "bankName" });
    if (!/^[A-Z0-9]{5,34}$/.test(accountNumber)) {
      throw new ApiError(400, "Enter your account number or IBAN: 5 to 34 letters and digits.", { field: "accountNumber" });
    }
    return {
      summary: `${bankName} ••${accountNumber.slice(-4)}`,
      bankName,
      last4: accountNumber.slice(-4),
      accountName,
      text: `Bank: ${bankName}\nAccount name: ${accountName}\nAccount number: ${accountNumber}${extra ? `\nSWIFT / routing: ${extra}` : ""}`,
    };
  }
  const network = clean(input.network, 30);
  const address = clean(input.address, 120);
  if (network.length < 2) throw new ApiError(400, "Enter the coin and network, for example USDT (TRC20).", { field: "network" });
  if (!/^[A-Za-z0-9:._-]{20,120}$/.test(address)) {
    throw new ApiError(400, "Enter your wallet address. Check it carefully: a wrong address cannot be undone.", { field: "address" });
  }
  return {
    summary: `${network} wallet ••${address.slice(-4)}`,
    bankName: network,
    last4: address.slice(-4),
    accountName: "",
    text: `Coin / network: ${network}\nWallet address: ${address}`,
  };
}

/** A customer asks to be paid. The amount leaves the balance now and waits for staff to send it. */
export async function requestWithdrawal(userId: string, input: Record<string, unknown>) {
  const method = WITHDRAW_METHODS.find((m) => m === input.method);
  if (!method) throw new ApiError(400, "Choose how you want to be paid.", { field: "method" });
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount < PAYMENT_LIMITS.minWithdrawal || amount > PAYMENT_LIMITS.maxWithdrawal) {
    throw new ApiError(
      400,
      `Enter a whole amount between $${PAYMENT_LIMITS.minWithdrawal} and $${PAYMENT_LIMITS.maxWithdrawal.toLocaleString("en-US")}.`,
      { field: "amount" },
    );
  }
  const details = payoutDetails(method, input);
  if (!(await getMethodSettings()).withdraw[method]) {
    throw new ApiError(409, `Withdrawal by ${METHOD_LABEL[method].toLowerCase()} is not available right now.`, { field: "method" });
  }

  const id = `ESX${randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`;
  await transaction(async (q) => {
    const user = (await q("SELECT balance_kobo, email_verified FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!user) throw new ApiError(401, "Log in to continue.");
    if (emailMode() === "on" && !user.email_verified) {
      throw new ApiError(403, "Verify your email address before withdrawing. You can do this in your wallet, under Account.");
    }
    const pending = await q("SELECT 1 FROM payments WHERE user_id = $1 AND kind = 'withdrawal' AND status = 'pending'", [userId]);
    if (pending.rows.length > 0) throw new ApiError(409, "You already have a withdrawal in progress. Wait for it to finish.");
    if (Number(user.balance_kobo) < amount * 100) {
      throw new ApiError(402, "Your balance is too low for this withdrawal.", { field: "amount" });
    }
    const now = Date.now();
    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [amount * 100, userId]);
    await q(
      `INSERT INTO payments (id, user_id, kind, amount_kobo, status, method, reference, bank_name, account_last4, account_name, created_at, updated_at)
       VALUES ($1, $2, 'withdrawal', $3, 'pending', $4, $5, $6, $7, $8, $9, $9)`,
      [id, userId, amount * 100, method, details.text, details.bankName, details.last4, details.accountName, now],
    );
    await addTransaction(q, userId, "withdrawal", -amount * 100, `Withdrawal to ${details.summary}`);
  });
  await notifyStaff("withdrawal", async () => ({
    subject: `Withdrawal to pay: ${money(amount)} by ${METHOD_LABEL[method].toLowerCase()}`,
    lines: [
      `${await customerLabel(userId)} asked to withdraw ${money(amount)} to ${details.summary}.`,
      "The amount has already left their balance. The full payout details are in the back office. Send the money, then mark it paid, or reject it to return the amount.",
    ],
    action: link("Review withdrawals", "/admin#payments"),
  }));
  await notifyCustomer(userId, "payments", () => ({
    subject: `We received your ${money(amount)} withdrawal request`,
    lines: [
      `Your request to withdraw ${money(amount)} to ${details.summary} is being processed. The amount has been taken from your balance while we send it.`,
      "We will email you as soon as the money is on its way. If you did not ask for this, reply to this email straight away.",
    ],
    action: link("Open your wallet", "/wallet"),
  }));
  return id;
}

/** Staff: mark a withdrawal as paid once the money has been sent, or reject it and return the amount. */
export async function reviewWithdrawal(adminId: string, paymentId: string, paid: boolean, note?: unknown) {
  const sent = clean(note, 120);
  const outcome = await transaction(async (q) => {
    const payment = (await q("SELECT * FROM payments WHERE id = $1 AND kind = 'withdrawal' AND method IS NOT NULL FOR UPDATE", [paymentId])).rows[0];
    if (!payment) throw new ApiError(404, "No such withdrawal request.");
    if (payment.status !== "pending") throw new ApiError(409, "This request has already been dealt with.");
    const label = METHOD_LABEL[payment.method as ManualMethod] ?? "Manual";
    const user = (await q("SELECT phone FROM users WHERE id = $1", [payment.user_id])).rows[0];
    const now = Date.now();
    const amount = `$${dollars(payment.amount_kobo).toLocaleString("en-US")}`;
    await q("UPDATE payments SET status = $1, provider_id = $2, updated_at = $3 WHERE id = $4", [paid ? "successful" : "failed", sent || null, now, paymentId]);
    if (!paid) {
      await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payment.amount_kobo, payment.user_id]);
      await addTransaction(q, payment.user_id, "refund", Number(payment.amount_kobo), "Withdrawal not approved. Amount returned.");
    }
    await q("INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES ($1, $2, $3, $4, $5)", [
      now,
      adminId,
      paid ? "pay withdrawal" : "reject withdrawal",
      paymentId,
      `${label}, ${amount}, ${user?.phone ?? ""}${sent ? `, ${sent}` : ""}`,
    ]);
    return { userId: payment.user_id as string, label, amount: dollars(payment.amount_kobo), where: `${payment.bank_name ?? ""} ••${payment.account_last4 ?? ""}`.trim() };
  });
  await notifyCustomer(outcome.userId, "payments", () =>
    paid
      ? {
          subject: `Your ${money(outcome.amount)} withdrawal has been sent`,
          lines: [
            `We have sent ${money(outcome.amount)} by ${outcome.label.toLowerCase()} to ${outcome.where}.`,
            outcome.label === "Crypto"
              ? "It should reach your wallet once the network confirms it."
              : "Bank transfers can take one to three working days to show in your account.",
          ],
          action: link("Open your wallet", "/wallet"),
        }
      : {
          subject: "Your withdrawal was not approved",
          lines: [
            `We could not complete your ${money(outcome.amount)} withdrawal, so the full amount has been returned to your ESBet balance.`,
            "This is usually because the payout details were incomplete. Check them and try again, or reply to this email.",
          ],
          action: link("Open your wallet", "/wallet"),
        },
  );
}
