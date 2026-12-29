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

/** `again`: one that was refused or had no room before. Refused, it isn't counted: one address that takes nothing, tried again and again, isn't our mailbox. */
export async function sendMail(msg: { to: string; subject: string; text: string; html: string }, { again = false } = {}) {
  if (!mailConfigured()) throw new Error("Email isn't configured (SMTP_URL)");
  transport ??= nodemailer.createTransport(process.env.SMTP_URL);
  try {
    await transport.sendMail({ from: sender(), ...msg });
    heard(true);
  } catch (err) {
    if (!again && !noSuchAddress(err)) heard(false);
    throw err;
  }
}

/** Refused for the address it goes to: that says nothing about our mailbox. (5.1.7 and 5.1.8 are about the address it comes from, ours: then none goes out.) */
export const noSuchAddress = (err: unknown) => /\b5\.1\.(?:[0-6]|10)\b/.test(mailError(err));

const HOUR = 60 * 60_000;
/** One is an accident; after more than these in an hour whoever runs the server hears of it (vps/trouble-tells.sh). */
const REFUSALS = 3;
/** Or when the last so many were all refused, however far apart: on some days few people ask for one. */
const IN_A_ROW = 3;
let inARow = 0;
let refusals: number[] = [];
/** The last one did. False from a start of the server until the first has gone out. */
let wentOut = false;
let refusing = false;

function heard(ok: boolean, now = Date.now()) {
  wentOut = ok;
  inARow = ok ? 0 : inARow + 1;
  if (!ok) refusals.push(now);
  mailState(now);
}

/**
 * Whether our mails go out, for /api/health. Undefined where there are none, and while it isn't known: none has gone out since the
 * server started, or the last one didn't. Refusing until one went out again: that none was tried since doesn't mean that it's over.
 */
export function mailState(now = Date.now()): "sending" | "refused" | undefined {
  if (!mailConfigured()) return undefined;
  refusals = refusals.filter((t) => now - t < HOUR);
  if (refusals.length > REFUSALS || inARow >= IN_A_ROW) refusing = true;
  else if (wentOut) refusing = false;
  return refusing ? "refused" : wentOut ? "sending" : undefined;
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
