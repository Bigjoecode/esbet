import "server-only";

import { randomUUID } from "node:crypto";
import { addTransaction, onDeposit } from "./account";
import { ApiError } from "./auth";
import { query, transaction } from "./db";
import { emailMode } from "./email";
import {
  createCheckout,
  createTransfer,
  getTransfer,
  listBanks,
  resolveAccount,
  verifyTransaction,
  type FlwTransaction,
} from "./flutterwave";
import { paymentsMode } from "./mode";

export const PAYMENT_LIMITS = {
  minDeposit: 5,
  maxDeposit: 5_000,
  minWithdrawal: 10,
  maxWithdrawal: 5_000,
};

/** Flutterwave's sandbox completes a transfer only when its reference ends with this suffix. */
const TEST_SUFFIX = "_PMCKDU_1";

const toKobo = (money: number) => Math.round(money * 100);
const newId = (prefix: string) => `${prefix}${randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`;

function wholeAmount(value: unknown, min: number, max: number): number {
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < min || amount > max) {
    throw new ApiError(
      400,
      `Enter a whole amount between $${min.toLocaleString("en-US")} and $${max.toLocaleString("en-US")}.`,
      { field: "amount" },
    );
  }
  return amount;
}

function requireEnabled() {
  if (paymentsMode() === "off") throw new ApiError(503, "Payments are not available right now.");
}

/* ---------- deposits ---------- */

/** Create a pending deposit and return the Flutterwave checkout link. */
export async function startDeposit(userId: string, input: { amount: unknown; email: unknown }, origin: string) {
  requireEnabled();
  const amount = wholeAmount(input.amount, PAYMENT_LIMITS.minDeposit, PAYMENT_LIMITS.maxDeposit);

  const found = await query("SELECT name, phone, email, email_verified FROM users WHERE id = $1", [userId]);
  const user = found.rows[0];
  if (!user) throw new ApiError(401, "Log in to continue.");

  // Flutterwave needs an email for the receipt; ask once and remember it
  // a verified address is never replaced from the deposit form
  const email = String((user.email_verified ? user.email : (input.email ?? user.email)) ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    throw new ApiError(400, "Enter a valid email address for your payment receipt.", { field: "email" });
  }
  if (email !== user.email) await query("UPDATE users SET email = $1 WHERE id = $2", [email, userId]);

  const id = newId("ESD");
  const now = Date.now();
  await query(
    "INSERT INTO payments (id, user_id, kind, amount_kobo, status, created_at, updated_at) VALUES ($1, $2, 'deposit', $3, 'pending', $4, $4)",
    [id, userId, toKobo(amount), now],
  );
  try {
    return await createCheckout({
      txRef: id,
      amount,
      redirectUrl: `${origin}/wallet`,
      customer: { email, name: user.name, phone: user.phone },
    });
  } catch (err) {
    await query("UPDATE payments SET status = 'failed', updated_at = $1 WHERE id = $2", [Date.now(), id]);
    throw err instanceof ApiError ? err : new ApiError(502, "Could not reach the payment provider. Try again.");
  }
}

/**
 * Credit a deposit from a transaction Flutterwave has verified. Safe to call any number of
 * times for the same payment: the redirect and the webhook both end up here.
 */
async function creditDeposit(tx: FlwTransaction, onlyForUser?: string): Promise<"credited" | "failed" | "pending" | "unknown"> {
  return transaction(async (q) => {
    const found = await q("SELECT * FROM payments WHERE id = $1 AND kind = 'deposit' FOR UPDATE", [tx.tx_ref]);
    const payment = found.rows[0];
    if (!payment || (onlyForUser && payment.user_id !== onlyForUser)) return "unknown";
    if (payment.status === "successful") return "credited";

    const now = Date.now();
    if (tx.status === "failed") {
      await q("UPDATE payments SET status = 'failed', provider_id = $1, updated_at = $2 WHERE id = $3", [String(tx.id), now, payment.id]);
      return "failed";
    }
    if (tx.status !== "successful") return "pending";

    // a paid transaction in the wrong currency or for less than requested is not credited
    if (tx.currency !== "USD" || toKobo(Number(tx.amount)) < Number(payment.amount_kobo)) {
      await q("UPDATE payments SET status = 'failed', provider_id = $1, updated_at = $2 WHERE id = $3", [String(tx.id), now, payment.id]);
      console.error(`Deposit ${payment.id}: paid amount or currency does not match. Review transaction ${tx.id}.`);
      return "failed";
    }
    await q("UPDATE payments SET status = 'successful', provider_id = $1, updated_at = $2 WHERE id = $3", [String(tx.id), now, payment.id]);
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payment.amount_kobo, payment.user_id]);
    await addTransaction(q, payment.user_id, "deposit", Number(payment.amount_kobo), "Flutterwave deposit");
    await onDeposit(q, payment.user_id, Number(payment.amount_kobo));
    return "credited";
  });
}

/** Called when the customer returns from checkout. */
export async function confirmDeposit(userId: string, input: { transactionId: unknown; txRef: unknown; cancelled: unknown }) {
  requireEnabled();
  const txRef = String(input.txRef ?? "");
  if (input.cancelled === true) {
    await query(
      "UPDATE payments SET status = 'failed', updated_at = $1 WHERE id = $2 AND user_id = $3 AND kind = 'deposit' AND status = 'pending'",
      [Date.now(), txRef, userId],
    );
    return "failed" as const;
  }
  const tx = await verifyTransaction(String(input.transactionId ?? ""));
  if (!tx || tx.tx_ref !== txRef) throw new ApiError(400, "We could not confirm this payment. If you were charged, it will be credited shortly.");
  return creditDeposit(tx, userId);
}

/* ---------- withdrawals ---------- */

export async function lookupAccount(input: { bankCode: unknown; accountNumber: unknown }) {
  requireEnabled();
  const bankCode = String(input.bankCode ?? "");
  const accountNumber = String(input.accountNumber ?? "");
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new ApiError(400, "Account numbers are 10 digits.", { field: "accountNumber" });
  }
  const bank = (await listBanks()).find((b) => b.code === bankCode);
  if (!bank) throw new ApiError(400, "Choose your bank.", { field: "bankCode" });
  const accountName = await resolveAccount(bankCode, accountNumber);
  if (!accountName) {
    throw new ApiError(400, "We could not find that account. Check the bank and account number.", { field: "accountNumber" });
  }
  return { bank, accountNumber, accountName };
}

/** Settle a withdrawal once Flutterwave reports the transfer result. Idempotent. */
async function finishWithdrawal(paymentId: string, succeeded: boolean) {
  await transaction(async (q) => {
    const found = await q("SELECT * FROM payments WHERE id = $1 AND kind = 'withdrawal' FOR UPDATE", [paymentId]);
    const payment = found.rows[0];
    if (!payment || payment.status !== "pending") return;
    await q("UPDATE payments SET status = $1, updated_at = $2 WHERE id = $3", [succeeded ? "successful" : "failed", Date.now(), paymentId]);
    if (succeeded) return;
    await q("UPDATE users SET balance_kobo = balance_kobo + $1 WHERE id = $2", [payment.amount_kobo, payment.user_id]);
    await addTransaction(q, payment.user_id, "refund", Number(payment.amount_kobo), "Withdrawal failed. Amount returned.");
  });
}

/** Take the amount from the balance first, then ask Flutterwave to send it. */
export async function startWithdrawal(userId: string, input: { amount: unknown; bankCode: unknown; accountNumber: unknown }) {
  requireEnabled();
  const amount = wholeAmount(input.amount, PAYMENT_LIMITS.minWithdrawal, PAYMENT_LIMITS.maxWithdrawal);
  const { bank, accountNumber, accountName } = await lookupAccount(input);
  const id = newId("ESW");
  const last4 = accountNumber.slice(-4);

  await transaction(async (q) => {
    const found = await q("SELECT balance_kobo, demo_funded, email_verified FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const user = found.rows[0];
    if (!user) throw new ApiError(401, "Log in to continue.");
    if (emailMode() === "on" && !user.email_verified) {
      throw new ApiError(403, "Verify your email address before withdrawing. You can do this in your wallet, under Account.");
    }
    // demo credits must never leave as real money
    if (paymentsMode() === "live" && user.demo_funded) {
      throw new ApiError(403, "This account holds demo credits and cannot withdraw. Contact support.");
    }
    const pending = await q("SELECT 1 FROM payments WHERE user_id = $1 AND kind = 'withdrawal' AND status = 'pending'", [userId]);
    if (pending.rows.length > 0) throw new ApiError(409, "You already have a withdrawal in progress. Wait for it to finish.");
    if (Number(user.balance_kobo) < toKobo(amount)) {
      throw new ApiError(402, "Your balance is too low for this withdrawal.", { field: "amount" });
    }
    const now = Date.now();
    await q("UPDATE users SET balance_kobo = balance_kobo - $1 WHERE id = $2", [toKobo(amount), userId]);
    await q(
      `INSERT INTO payments (id, user_id, kind, amount_kobo, status, bank_name, account_last4, account_name, created_at, updated_at)
       VALUES ($1, $2, 'withdrawal', $3, 'pending', $4, $5, $6, $7, $7)`,
      [id, userId, toKobo(amount), bank.name, last4, accountName, now],
    );
    await addTransaction(q, userId, "withdrawal", -toKobo(amount), `Withdrawal to ${bank.name} ••${last4}`);
  });

  const reference = paymentsMode() === "test" ? id + TEST_SUFFIX : id;
  try {
    const res = await createTransfer({ reference, bankCode: bank.code, accountNumber, amount });
    if (!res.ok || res.data?.status === "FAILED") {
      // Flutterwave refused the transfer outright, so nothing was sent: give the money back
      console.error(`Withdrawal ${id} rejected: ${res.message}`);
      await finishWithdrawal(id, false);
      throw new ApiError(502, "The withdrawal could not be sent and your balance was restored. Try again later.");
    }
    await query("UPDATE payments SET provider_id = $1, updated_at = $2 WHERE id = $3", [String(res.data!.id), Date.now(), id]);
    if (res.data!.status === "SUCCESSFUL") await finishWithdrawal(id, true);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // No answer from Flutterwave: the transfer may or may not exist, so the money stays
    // reserved until the webhook or a manual review settles it. Never refund on a guess.
    console.error(`Withdrawal ${id}: no response from Flutterwave. Left pending for review.`, err);
  }
  return id;
}

/* ---------- webhook and reconciliation ---------- */

const paymentIdFromReference = (reference: string) => reference.split("_PMCKDU_")[0];

/** Handle a Flutterwave webhook whose signature has already been checked. */
export async function handleWebhook(payload: { event?: unknown; data?: { id?: unknown } }) {
  const id = String(payload.data?.id ?? "");
  if (payload.event === "charge.completed") {
    const tx = await verifyTransaction(id);
    if (tx) await creditDeposit(tx);
  } else if (payload.event === "transfer.completed") {
    const transfer = await getTransfer(id);
    if (transfer?.status === "SUCCESSFUL" || transfer?.status === "FAILED") {
      await finishWithdrawal(paymentIdFromReference(String(transfer.reference)), transfer.status === "SUCCESSFUL");
    }
  }
}

/** Backup for missed webhooks: check a user's in-flight withdrawals and expire abandoned deposits. */
export async function reconcilePayments(userId: string) {
  if (paymentsMode() === "off") return;
  try {
    const now = Date.now();
    await query(
      "UPDATE payments SET status = 'failed', updated_at = $1 WHERE user_id = $2 AND kind = 'deposit' AND method IS NULL AND status = 'pending' AND created_at < $3",
      [now, userId, now - 86_400_000],
    );
    const pending = await query(
      "SELECT id, provider_id FROM payments WHERE user_id = $1 AND kind = 'withdrawal' AND status = 'pending' AND provider_id IS NOT NULL AND updated_at < $2 LIMIT 3",
      [userId, now - 60_000],
    );
    for (const row of pending.rows) {
      const transfer = await getTransfer(row.provider_id);
      if (transfer?.status === "SUCCESSFUL" || transfer?.status === "FAILED") {
        await finishWithdrawal(row.id, transfer.status === "SUCCESSFUL");
      } else {
        await query("UPDATE payments SET updated_at = $1 WHERE id = $2", [now, row.id]);
      }
    }
  } catch (err) {
    // reconciliation is best effort; the account must still load
    console.error("Payment reconciliation failed", err);
  }
}
