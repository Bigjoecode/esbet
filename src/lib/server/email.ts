import "server-only";

/**
 * Outgoing email. Two ways to send, whichever is set up:
 *  - a mailbox (SMTP): SMTP_HOST, SMTP_USER and SMTP_PASSWORD, for example the site's own
 *    support@ mailbox. SMTP_PORT defaults to 465.
 *  - Resend (https://resend.com): RESEND_API_KEY.
 *
 * on  — one of them is set: emails are sent. The mailbox wins if both are.
 * log — neither, not in production: the email is printed to the server console, for local development.
 * off — neither in production: nothing is sent, and features that need email say so.
 */
import nodemailer from "nodemailer";

export type EmailMode = "on" | "log" | "off";

const smtpReady = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);

export function emailMode(): EmailMode {
  if (smtpReady() || process.env.RESEND_API_KEY) return "on";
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
  const text = lines.join("\n\n");
  const html = lines.map((l) => `<p style="font:16px/1.5 system-ui,sans-serif;color:#111">${escapeHtml(l)}</p>`).join("");
  try {
    if (smtpReady()) {
      const port = Number(process.env.SMTP_PORT ?? 465);
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465, // other ports start plain and upgrade with STARTTLS
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
        connectionTimeout: 10_000,
        socketTimeout: 15_000,
      });
      // a mailbox only sends as itself, so the sender defaults to the mailbox address
      await transport.sendMail({ from: process.env.EMAIL_FROM ?? `ESBet <${process.env.SMTP_USER}>`, to, subject, text, html });
      return true;
    }
    const res = await fetch(`${process.env.RESEND_BASE_URL ?? "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // the domain must be verified in Resend before it will send from this address
        from: process.env.EMAIL_FROM ?? "ESBet <support@esbet.online>",
        to: [to],
        subject,
        text,
        html,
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
