import "server-only";

export type PaymentsMode = "off" | "test" | "live";

let warned = false;

/**
 * off  — no Flutterwave key: the wallet only has demo credits.
 * test — a Flutterwave test key: deposits and withdrawals run against Flutterwave's sandbox.
 * live — a live key AND ALLOW_LIVE_PAYMENTS=true. Real money. A live key on its own is ignored,
 *        so real payments can never be switched on by accident.
 */
/**
 * Demo credits: a free starting balance and free top-ups, for trying the site with play money.
 * Off unless DEMO_CREDITS=true, and never on alongside live card payments.
 */
export function demoCredits(): boolean {
  return process.env.DEMO_CREDITS === "true" && paymentsMode() !== "live";
}

export function paymentsMode(): PaymentsMode {
  const key = process.env.FLW_SECRET_KEY ?? "";
  if (!key) return "off";
  if (key.startsWith("FLWSECK_TEST")) return "test";
  if (process.env.ALLOW_LIVE_PAYMENTS === "true") return "live";
  if (!warned) {
    warned = true;
    console.error("A live Flutterwave key is set but ALLOW_LIVE_PAYMENTS is not 'true'. Payments stay off.");
  }
  return "off";
}
