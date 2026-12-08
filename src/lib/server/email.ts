import "server-only";

/**
 * Outgoing email, through Resend (https://resend.com).
 *
 * on  — RESEND_API_KEY is set: emails are sent.
 * log — no key, not in production: the email is printed to the server console, for local development.
 * off — no key in production: nothing is sent, and features that need email say so.
 */
export type EmailMode = "on" | "log" | "off";

export function emailMode(): EmailMode {
  if (process.env.RESEND_API_KEY) return "on";
  return process.env.NODE_ENV === "production" ? "off" : "log";
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Send a plain message. Returns false if it could not be handed to the mail service. */
export async function sendEmail(to: string, subject: string, lines: string[]): Promise<boolean> {
  const mode = emailMode();
  if (mode === "off") return false;
  if (mode === "log") {
    console.log(`[email to ${to}] ${subject}\n${lines.join("\n")}`);
    return true;
  }
  try {
    const res = await fetch(`${process.env.RESEND_BASE_URL ?? "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // onboarding@resend.dev only delivers to the Resend account owner; set EMAIL_FROM to an address on a verified domain
        from: process.env.EMAIL_FROM ?? "ESBet <onboarding@resend.dev>",
        to: [to],
        subject,
        text: lines.join("\n\n"),
        html: lines.map((l) => `<p style="font:16px/1.5 system-ui,sans-serif;color:#111">${escapeHtml(l)}</p>`).join(""),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) console.error(`Email send failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error(`Email send failed: ${err instanceof Error ? err.message : "unknown error"}`);
    return false;
  }
}
