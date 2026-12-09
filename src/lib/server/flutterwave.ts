import "server-only";

import { timingSafeEqual } from "node:crypto";
import { ApiError } from "./auth";
import { paymentsMode } from "./mode";

/** Flutterwave v3 REST client. Only this file talks to Flutterwave. */

const BASE = () => process.env.FLW_BASE_URL ?? "https://api.flutterwave.com/v3";

interface FlwResponse<T> {
  /** false when Flutterwave answered with an error; a network failure throws instead */
  ok: boolean;
  message: string;
  data: T | null;
}

async function flw<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<FlwResponse<T>> {
  if (paymentsMode() === "off") throw new ApiError(503, "Payments are not available right now.");
  const res = await fetch(`${BASE()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: T } | null;
  return {
    ok: res.ok && body?.status === "success",
    message: body?.message ?? `Flutterwave responded with HTTP ${res.status}`,
    data: body?.data ?? null,
  };
}

/** Create a hosted checkout and return the link to send the customer to. */
export async function createCheckout(input: {
  txRef: string;
  amount: number;
  redirectUrl: string;
  customer: { email: string; name: string; phone: string };
}): Promise<string> {
  const res = await flw<{ link: string }>("/payments", {
    method: "POST",
    body: {
      tx_ref: input.txRef,
      amount: input.amount,
      currency: "USD",
      redirect_url: input.redirectUrl,
      customer: { email: input.customer.email, name: input.customer.name, phonenumber: input.customer.phone },
      customizations: { title: "ESBet deposit" },
    },
  });
  if (!res.ok || !res.data?.link) throw new ApiError(502, "Could not start the payment. Try again.");
  return res.data.link;
}

export interface FlwTransaction {
  id: number;
  tx_ref: string;
  status: string;
  amount: number;
  currency: string;
}

/** Ask Flutterwave for the truth about a charge. Never trust the redirect or the webhook body. */
export async function verifyTransaction(id: string): Promise<FlwTransaction | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  const res = await flw<FlwTransaction>(`/transactions/${id}/verify`);
  return res.ok ? res.data : null;
}

export interface Bank {
  code: string;
  name: string;
}

let banksCache: { at: number; banks: Bank[] } | null = null;

export async function listBanks(): Promise<Bank[]> {
  if (banksCache && Date.now() - banksCache.at < 6 * 3_600_000) return banksCache.banks;
  const res = await flw<Bank[]>("/banks/NG");
  if (!res.ok || !Array.isArray(res.data)) throw new ApiError(502, "Could not load the list of banks. Try again.");
  const banks = res.data
    .map((b) => ({ code: String(b.code), name: String(b.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  banksCache = { at: Date.now(), banks };
  return banks;
}

/** Look up the name on a bank account. Returns null if the bank does not recognise it. */
export async function resolveAccount(bankCode: string, accountNumber: string): Promise<string | null> {
  const res = await flw<{ account_name: string }>("/accounts/resolve", {
    method: "POST",
    body: { account_number: accountNumber, account_bank: bankCode },
  });
  return res.ok ? (res.data?.account_name ?? null) : null;
}

export interface FlwTransfer {
  id: number;
  reference: string;
  /** NEW or PENDING while in flight, then SUCCESSFUL or FAILED */
  status: string;
}

export async function createTransfer(input: {
  reference: string;
  bankCode: string;
  accountNumber: string;
  amount: number;
}): Promise<FlwResponse<FlwTransfer>> {
  return flw<FlwTransfer>("/transfers", {
    method: "POST",
    body: {
      account_bank: input.bankCode,
      account_number: input.accountNumber,
      amount: input.amount,
      currency: "USD",
      debit_currency: "USD",
      reference: input.reference,
      narration: "ESBet withdrawal",
    },
  });
}

export async function getTransfer(id: string): Promise<FlwTransfer | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  const res = await flw<FlwTransfer>(`/transfers/${id}`);
  return res.ok ? res.data : null;
}

/** Webhooks carry the secret hash from the Flutterwave dashboard in the verif-hash header. */
export function isValidWebhook(request: Request): boolean {
  const expected = Buffer.from(process.env.FLW_WEBHOOK_HASH ?? "");
  const actual = Buffer.from(request.headers.get("verif-hash") ?? "");
  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
}
