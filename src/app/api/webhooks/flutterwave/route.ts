import { isValidWebhook } from "@/lib/server/flutterwave";
import { handleWebhook } from "@/lib/server/payments";

/**
 * Flutterwave webhook. Set this URL and a secret hash in the Flutterwave dashboard,
 * and the same hash in FLW_WEBHOOK_HASH. The payload is only a hint: every event is
 * re-checked against Flutterwave's API before any balance changes.
 */
export async function POST(request: Request) {
  if (!isValidWebhook(request)) return new Response("Unauthorized", { status: 401 });
  try {
    await handleWebhook((await request.json().catch(() => ({}))) ?? {});
    return new Response("OK");
  } catch (err) {
    console.error("Flutterwave webhook failed", err);
    // a non-200 makes Flutterwave retry later
    return new Response("Error", { status: 500 });
  }
}
