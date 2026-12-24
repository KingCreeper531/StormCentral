/**
 * Password hashing with Node's built-in scrypt (memory-hard; no native deps).
 * Parameters follow OWASP's scrypt guidance (N=2^15, r=8, p=3 ≈ 32 MiB).
 * Encoded as `scrypt$N$r$p$salt$hash` so parameters can be raised later
 * without invalidating existing hashes.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** This one waited its turn for as long as makes sense (guard.ts turns it into "try again shortly"). */
export class PasswordsBusy extends Error {}

/**
 * Each check takes 32 MB and a good part of a second of a processor, on the same four threads Node looks up addresses and
 * compresses answers with. So two at a time, which leaves the feeds and the warnings theirs, and the rest wait: whoever
 * has tried least lately (`tries`, from their address) goes first, so somebody signing in once doesn't stand in line
 * behind those who try over and over.
 */
const AT_ONCE = 2;
/** Fewer than Caddy lets through to signing in at a time (@signin in vps/setup.sh), so a full line is told so at once. */
export const MAX_WAITING = 128;
const LONG_LINE = 30;
/** Long enough for a couple of hundred people signing in within seconds; Cloudflare gives up at 100. */
const MAX_WAIT_MS = 45_000;

interface Waiting {
  tries: number;
  go: () => void;
  giveUp: () => void;
}
let running = 0;
const waiting: Waiting[] = [];

export interface Turn {
  /** Tries from the same address in the last minutes, with this one. */
  tries?: number;
  /** Waits however long it takes, where giving up would lose something (a reset link works only once). */
  mustRun?: boolean;
}

function myTurn({ tries = 0, mustRun = false }: Turn): Promise<void> {
  return new Promise((resolve, reject) => {
    const me: Waiting = {
      tries: mustRun ? 0 : tries,
      go: () => (clearTimeout(timer), resolve()),
      giveUp: () => {
        clearTimeout(timer);
        waiting.splice(waiting.indexOf(me), 1);
        reject(new PasswordsBusy());
      },
    };
    const timer = mustRun ? undefined : setTimeout(me.giveUp, MAX_WAIT_MS);
    // Fewest tries first. Among the same, who came first; in a long line the newest, who is surely still there, while a
    // flood's first wave (one try each, from hundreds of addresses) would keep everybody after it waiting for too long.
    const newest = waiting.length >= LONG_LINE;
    const at = waiting.findIndex((w) => (newest ? w.tries >= me.tries : w.tries > me.tries));
    waiting.splice(at < 0 ? waiting.length : at, 0, me);
    if (waiting.length > MAX_WAITING) waiting.at(-1)!.giveUp();
  });
}

async function scrypt(pw: string, salt: Buffer, keylen: number, opts: ScryptOptions, turn: Turn = {}): Promise<Buffer> {
  if (running >= AT_ONCE) await myTurn(turn); // counted by whoever hands it over
  else running++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scryptCb(pw.normalize("NFKC"), salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
    );
  } finally {
    const next = waiting.shift();
    if (next) next.go();
    else running--;
  }
}

const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEYLEN = 32;
const maxmem = (N: number, r: number, p: number) => 128 * N * r * p + 1024 * 1024;

export async function hashPassword(password: string, turn?: Turn): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { ...PARAMS, maxmem: maxmem(PARAMS.N, PARAMS.r, PARAMS.p) }, turn);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, encoded: string, turn?: Turn): Promise<boolean> {
  const [alg, n, r, p, saltB64, hashB64] = encoded.split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const N = Number(n);
  const R = Number(r);
  const P = Number(p);
  if (![N, R, P].every((x) => Number.isInteger(x) && x > 0)) return false;
  const expected = Buffer.from(hashB64, "base64url");
  const key = await scrypt(password, Buffer.from(saltB64, "base64url"), expected.length, {
    N,
    r: R,
    p: P,
    maxmem: maxmem(N, R, P),
  }, turn);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

let dummy: Promise<string> | null = null;

/**
 * Burns the same CPU as a real verification. Called when the user doesn't
 * exist so response timing can't be used to enumerate accounts.
 */
export async function verifyAgainstDummy(password: string, turn?: Turn): Promise<false> {
  dummy ??= hashPassword("stormcentral-timing-equaliser", { mustRun: true });
  await verifyPassword(password, await dummy, turn);
  return false;
}
