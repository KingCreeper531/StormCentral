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

/** Sign-in codes asked for from one address, in a quarter of an hour. */
export const CODES_PER_IP = 20;
/** And to one mailbox: nobody can flood it, and five tries at each are no way to guess one. */
export const CODES_PER_HOUR = 5;
export const CODES_PER_DAY = 10;

/** Times a device is asked to sign for one address in a quarter of an hour. A page that offers it beside the name asks anew every minute. */
export const PASSKEYS_ASKED_PER_IP = 400;
