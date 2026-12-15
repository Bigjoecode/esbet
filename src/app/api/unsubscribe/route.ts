import { connection } from "next/server";
import { applyUnsubscribe } from "@/lib/server/digest";

/**
 * Unsubscribe from the daily email. POST is the one-click endpoint mail apps call (from the
 * List-Unsubscribe header); GET is the human link in the email, which opts the customer out
 * and shows a short confirmation page. The token in the link proves it is really them.
 */
async function handle(request: Request): Promise<boolean> {
  const q = new URL(request.url).searchParams;
  return applyUnsubscribe(q.get("u") ?? "", q.get("t") ?? "").catch(() => false);
}

export async function POST(request: Request) {
  await connection();
  await handle(request);
  return new Response(null, { status: 204 });
}

export async function GET(request: Request) {
  await connection();
  const ok = await handle(request);
  const title = ok ? "You're unsubscribed" : "Link expired";
  const msg = ok
    ? "You won't get the daily top-matches email any more. You'll still get important emails about your account, deposits and withdrawals."
    : "We couldn't process that unsubscribe link. Please open the most recent email and try again, or contact support@esbet.online.";
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#0d0f12;color:#e8eaed;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center}
.c{max-width:28rem;padding:2rem;text-align:center}.b{display:inline-block;background:#c8f53c;color:#0d0f12;font-weight:700;border-radius:.5rem;padding:.6rem 1.2rem;text-decoration:none;margin-top:1.25rem}h1{font-size:1.4rem;margin:0 0 .5rem}p{color:#9aa0a6;line-height:1.5}</style></head>
<body><div class="c"><h1>${title}</h1><p>${msg}</p><a class="b" href="/">Back to ESBet</a></div></body></html>`;
  return new Response(page, { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
