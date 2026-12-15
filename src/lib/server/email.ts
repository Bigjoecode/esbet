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
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

export type EmailMode = "on" | "log" | "off";
/** A button under the message. */
export interface EmailAction {
  label: string;
  url: string;
}

/** The domain mail is sent from: the part after @ in the mailbox address. */
const SENDER_DOMAIN = (process.env.SMTP_USER ?? "support@esbet.online").split("@")[1] || "esbet.online";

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

/** The message as HTML: the brand bar, the paragraphs, an optional button and the footer. */
function layout(lines: string[], action?: EmailAction) {
  const font = "font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const body = lines
    .map((l) => `<p style="margin:0 0 14px;${font};font-size:16px;line-height:1.5;color:#111">${escapeHtml(l)}</p>`)
    .join("");
  const button = action
    ? `<p style="margin:22px 0 6px"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#c8f53c;color:#0a0d12;${font};font-size:15px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:8px">${escapeHtml(action.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f2f4f7;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0a0d12;padding:16px 24px;${font};font-size:22px;font-weight:800;letter-spacing:.5px"><span style="background:#c8f53c;color:#0a0d12;padding:2px 6px;border-radius:4px">ES</span> <span style="color:#fff">BET</span></td></tr>
<tr><td style="padding:24px">${body}${button}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e5e7eb;${font};font-size:12px;line-height:1.5;color:#6b7280">You get this email because of your ESBet account. Questions? Reply to this email.<br>18+ only. Betting can be addictive. Play responsibly.</td></tr>
</table></body></html>`;
}

/** Extra options for one message. `listUnsubscribe` adds the one-click unsubscribe headers. */
export interface EmailOptions {
  listUnsubscribe?: string;
}

/** Hand one message to the mail service. Throws with the service's reason when it refuses. */
async function deliver(to: string | string[], subject: string, lines: string[], action?: EmailAction, opts?: EmailOptions) {
  const text = [...lines, ...(action ? [`${action.label}: ${action.url}`] : [])].join("\n\n");
  const html = layout(lines, action);
  const unsub = opts?.listUnsubscribe
    ? { "List-Unsubscribe": `<${opts.listUnsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    : {};
  if (smtpReady()) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      // the name this server gives when it connects; a random cloud host name looks like spam
      name: SENDER_DOMAIN,
      port,
      secure: port === 465, // other ports start plain and upgrade with STARTTLS
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
    await transport.sendMail({
      from: fromAddress(),
      replyTo: process.env.SMTP_USER,
      to,
      subject,
      text,
      html,
      messageId: `<${randomUUID()}@${SENDER_DOMAIN}>`,
      headers: { "X-Entity-Ref-ID": randomUUID(), ...unsub }, // stops Gmail threading unrelated codes together
    });
    return;
  }
  const res = await fetch(`${process.env.RESEND_BASE_URL ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    // the domain must be verified in Resend before it will send from this address
    body: JSON.stringify({ from: fromAddress(), to: Array.isArray(to) ? to : [to], subject, text, html, ...(opts?.listUnsubscribe ? { headers: unsub } : {}) }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Send a message. Returns false if it could not be handed to the mail service. */
export async function sendEmail(to: string | string[], subject: string, lines: string[], action?: EmailAction, opts?: EmailOptions): Promise<boolean> {
  const mode = emailMode();
  if (mode === "off") return false;
  if (mode === "log") {
    console.log(`[email to ${to}] ${subject}\n${lines.join("\n")}${action ? `\n${action.label}: ${action.url}` : ""}`);
    return true;
  }
  try {
    await deliver(to, subject, lines, action, opts);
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
    await deliver(
      to,
      "ESBet test email",
      [
        "This is a test message from the ESBet back office.",
        "If you are reading it, the site can send email: verification codes, password resets and notifications will reach people.",
      ],
      { label: "Open ESBet", url: process.env.SITE_URL ?? "https://esbet.online" },
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 240) : "unknown error" };
  }
}
