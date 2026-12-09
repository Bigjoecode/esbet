import "server-only";

/**
 * Deposits paid outside the site: bank transfer, wire transfer and crypto.
 *
 * Staff enter the paying-in details for each method in the back office. A customer
 * picks a method, pays, and submits a request with their transfer reference. Nothing
 * is credited until staff have seen the money arrive and approve the request.
 */
import { randomUUID } from "node:crypto";
import { addTransaction, onDeposit } from "./account";
import { ApiError } from "./auth";
import { query, transaction } from "./db";
import { PAYMENT_LIMITS } from "./payments";

export const MANUAL_METHODS = ["bank", "wire", "crypto"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export const METHOD_LABEL: Record<ManualMethod, string> = {
  bank: "Bank transfer",
  wire: "Wire transfer",
  crypto: "Crypto",
};

export type MethodSettings = Record<ManualMethod, { enabled: boolean; instructions: string }>;

const SETTINGS_KEY = "pay:manual";
const MAX_INSTRUCTIONS = 1200;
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
  const out = {} as MethodSettings;
  for (const m of MANUAL_METHODS) {
    out[m] = { enabled: Boolean(saved[m]?.enabled), instructions: String(saved[m]?.instructions ?? "") };
  }
  return out;
}

/** Staff: set the paying-in details customers see, and switch each method on or off. */
export async function saveMethodSettings(adminId: string, input: unknown) {
  const body = (input ?? {}) as Record<string, { enabled?: unknown; instructions?: unknown } | undefined>;
  const next = {} as MethodSettings;
  for (const m of MANUAL_METHODS) {
    const instructions = String(body[m]?.instructions ?? "").trim();
    const enabled = body[m]?.enabled === true;
    if (instructions.length > MAX_INSTRUCTIONS) {
      throw new ApiError(400, `${METHOD_LABEL[m]}: keep the details under ${MAX_INSTRUCTIONS} characters.`);
    }
    if (enabled && instructions.length < 10) {
      throw new ApiError(400, `${METHOD_LABEL[m]}: enter the payment details before switching it on.`);
    }
    next[m] = { enabled, instructions };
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
    MANUAL_METHODS.map((m) => `${METHOD_LABEL[m]} ${next[m].enabled ? "on" : "off"}`).join(", "),
  ]);
}

/** What a customer sees: the methods that are switched on, and their own recent requests. */
export async function depositOptions(userId: string) {
  const settings = await getMethodSettings();
  const requests = await query(
    "SELECT id, method, amount_kobo, status, created_at FROM payments WHERE user_id = $1 AND kind = 'deposit' AND method IS NOT NULL ORDER BY created_at DESC LIMIT 5",
    [userId],
  );
  return {
    limits: { min: PAYMENT_LIMITS.minDeposit, max: PAYMENT_LIMITS.maxDeposit },
    methods: MANUAL_METHODS.filter((m) => settings[m].enabled).map((m) => ({
      id: m,
      name: METHOD_LABEL[m],
      instructions: settings[m].instructions,
    })),
    requests: requests.rows.map((r) => ({
      id: r.id as string,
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
  return id;
}

/**
 * Staff: approve a deposit once the money has arrived, or reject it. `received` is the
 * amount that actually arrived, when it differs from what the customer asked for.
 */
export async function reviewDeposit(adminId: string, paymentId: string, approve: boolean, received?: unknown) {
  await transaction(async (q) => {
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
      return;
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
  });
}
