import { tooMany } from "./guard";
import { rateLimit } from "./rate-limit";

const HOUR = 60 * 60_000;
/** From one address, which can be a whole school or a phone network's. */
const ACCOUNTS_PER_HOUR = 10;
const TRIES_PER_HOUR = 100;

const tryLater = (sec: number) => tooMany(sec, `Too many tries from this connection. Try again in ${Math.max(1, Math.ceil(sec / 60))} min.`);

/** Room for typing mistakes, but not for trying out which names and emails are taken. How many tries it was by now, or the refusal. */
export async function registerTry(ip: string): Promise<number | Response> {
  const tries = await rateLimit(`register-try:${ip}`, TRIES_PER_HOUR, HOUR);
  return tries.ok ? TRIES_PER_HOUR - tries.remaining : tryLater(tries.retryAfterSec);
}

/** Only what would make an account counts as one. */
export async function accountMade(ip: string): Promise<Response | null> {
  const made = await rateLimit(`register:${ip}`, ACCOUNTS_PER_HOUR, HOUR);
  return made.ok ? null : tryLater(made.retryAfterSec);
}

/** Wrong passwords from one address. A school or a phone network can be thousands of people behind one, so signing in isn't counted. */
export const FAILED_PER_IP = 40;
/** And for one account, from anywhere. */
export const FAILED_PER_ACCOUNT = 8;
/** Right ones for one account. */
export const RIGHT_PER_ACCOUNT = 60;
export const LOGIN_WINDOW_MS = 15 * 60_000;

/** Sign-in codes asked for from one address, in a quarter of an hour and in a day: a school is one address too. */
export const CODES_PER_IP = 20;
export const CODES_PER_IP_DAY = 60;
/**
 * To one mailbox from one address, in an hour and in a day. Names are public, so counted for the mailbox alone, a stranger
 * could use up its owner's.
 */
export const CODES_PER_HOUR = 3;
export const CODES_PER_DAY = 6;

/** Links for a new password for one address that was typed, from one connection: in an hour and in a day. */
export const RESETS_PER_HOUR = 3;
export const RESETS_PER_DAY = 5;
/**
 * Links that really went out for one connection in a day, and of those the ones to addresses nobody confirmed: whoever wants
 * to use up our mails would make accounts with such. Asking alone isn't counted: a phone network is one address for thousands.
 */
export const RESETS_SENT_PER_IP = 30;
export const RESETS_TO_UNSURE_PER_IP = 5;

/** Times a device is asked to sign for one address in a quarter of an hour. A page that offers it beside the name asks anew every minute. */
export const PASSKEYS_ASKED_PER_IP = 400;
