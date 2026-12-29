import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outgoing email (password resets). Configure with SMTP_URL, for example a
 * Gmail app password:
 *   smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465
 * MAIL_FROM sets the sender ("Storm Central <you@gmail.com>"); it defaults to
 * the SMTP user. Without SMTP_URL, reset emails are turned off.
 */
let transport: Transporter | null = null;

export const mailConfigured = () => !!process.env.SMTP_URL;

function sender(): string {
  if (process.env.MAIL_FROM) return process.env.MAIL_FROM;
  try {
    const user = decodeURIComponent(new URL(process.env.SMTP_URL!).username);
    return `Storm Central <${user}>`;
  } catch {
    return "Storm Central";
  }
}

export async function sendMail(msg: { to: string; subject: string; text: string; html: string }) {
  if (!mailConfigured()) throw new Error("Email isn't configured (SMTP_URL)");
  transport ??= nodemailer.createTransport(process.env.SMTP_URL);
  try {
    await transport.sendMail({ from: sender(), ...msg });
    heard(true);
  } catch (err) {
    // An address that isn't one says nothing about our mailbox, and anybody can type those.
    if (!/\b5\.1\.\d/.test(mailError(err))) heard(false);
    throw err;
  }
}

const HOUR = 60 * 60_000;
/** One is an accident; after more than these in an hour the owner hears of it (vps/trouble-tells.sh). */
const REFUSALS = 3;
let refusals: number[] = [];
let wentOut = true;
let refusing = false;

function heard(ok: boolean, now = Date.now()) {
  wentOut = ok;
  if (!ok) refusals.push(now);
  mailState(now);
}

/** Whether our mails go out, for /api/health: undefined where there are none. Refusing until one went out again: that none was tried since doesn't mean that it's over. */
export function mailState(now = Date.now()): "sending" | "refused" | undefined {
  if (!mailConfigured()) return undefined;
  refusals = refusals.filter((t) => now - t < HOUR);
  if (refusals.length > REFUSALS) refusing = true;
  else if (wentOut) refusing = false;
  return refusing ? "refused" : "sending";
}

/**
 * A send failure for the logs: nodemailer's error code, the SMTP reply code
 * and the message, with email addresses blanked out (a rejection quotes the
 * recipient's).
 */
export function mailError(err: unknown): string {
  const e = (err ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
  const message = String(e.message ?? err).replace(/[^\s<>()[\]"',;:]+@[^\s<>()[\]"',;:]+/g, "<address>");
  return [e.code, e.responseCode, message].filter((v) => v != null && v !== "").join(" ");
}
