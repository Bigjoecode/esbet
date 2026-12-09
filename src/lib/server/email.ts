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

/** How mail is sent, and from which address, for the back office. */
export function emailStatus() {
  const mode = emailMode();
  const via = smtpReady() ? "mailbox" : process.env.RESEND_API_KEY ? "resend" : null;
  return { mode, via, from: via ? fromAddress() : null };
}

// a mailbox only sends as itself, so the sender defaults to the mailbox address
const fromAddress = () => process.env.EMAIL_FROM ?? `ESBet <${smtpReady() ? process.env.SMTP_USER : "support@esbet.online"}>`;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Hand one message to the mail service. Throws with the service's reason when it refuses. */
async function deliver(to: string, subject: string, lines: string[]) {
  const text = lines.join("\n\n");
  const html = lines.map((l) => `<p style="font:16px/1.5 system-ui,sans-serif;color:#111">${escapeHtml(l)}</p>`).join("");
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
    await transport.sendMail({ from: fromAddress(), to, subject, text, html });
    return;
  }
  const res = await fetch(`${process.env.RESEND_BASE_URL ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    // the domain must be verified in Resend before it will send from this address
    body: JSON.stringify({ from: fromAddress(), to: [to], subject, text, html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Send a plain message. Returns false if it could not be handed to the mail service. */
export async function sendEmail(to: string, subject: string, lines: string[]): Promise<boolean> {
  const mode = emailMode();
  if (mode === "off") return false;
  if (mode === "log") {
    console.log(`[email to ${to}] ${subject}\n${lines.join("\n")}`);
    return true;
  }
  try {
    await deliver(to, subject, lines);
    return true;
  } catch (err) {
    console.error(`Email send failed: ${err instanceof Error ? err.message : "unknown error"}`);
    return false;
  }
}

/** Staff: send a test message and report the mail service's answer. */
export async function sendTestEmail(to: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (emailMode() !== "on") return { ok: false, error: "Email is not set up: add SMTP_HOST, SMTP_USER and SMTP_PASSWORD in Vercel, then redeploy." };
  try {
    await deliver(to, "ESBet test email", [
      "This is a test message from the ESBet back office.",
      "If you are reading it, the site can send email: verification codes and password resets will reach customers.",
    ]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 240) : "unknown error" };
  }
}
