/**
 * Password hashing with Node's built-in scrypt (memory-hard; no native deps).
 * Parameters follow OWASP's scrypt guidance (N=2^15, r=8, p=3 ≈ 32 MiB).
 * Encoded as `scrypt$N$r$p$salt$hash` so parameters can be raised later
 * without invalidating existing hashes.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** So many passwords are being checked that this one would wait too long (guard.ts turns it into "try again shortly"). */
export class PasswordsBusy extends Error {}

/**
 * Each check takes 32 MB and a good part of a second of a processor, on the same four threads Node looks up addresses and
 * compresses answers with. All four at once, for a rush of sign-ins or somebody flooding them, and nothing else gets
 * done: no feed is loaded, warnings neither. So two at a time, and only as many waiting as get their turn in a few seconds.
 */
const AT_ONCE = 2;
const MAX_WAITING = 30;
let running = 0;
const waiting: (() => void)[] = [];

async function scrypt(pw: string, salt: Buffer, keylen: number, opts: ScryptOptions, mustRun = false): Promise<Buffer> {
  if (running >= AT_ONCE) {
    if (waiting.length >= MAX_WAITING && !mustRun) throw new PasswordsBusy();
    await new Promise<void>((go) => waiting.push(go)); // its turn is counted by whoever hands it over
  } else running++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scryptCb(pw.normalize("NFKC"), salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
    );
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEYLEN = 32;
const maxmem = (N: number, r: number, p: number) => 128 * N * r * p + 1024 * 1024;

/** `mustRun`: waits however long it takes, where giving up would lose something (a reset link works only once). */
export async function hashPassword(password: string, { mustRun = false } = {}): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { ...PARAMS, maxmem: maxmem(PARAMS.N, PARAMS.r, PARAMS.p) }, mustRun);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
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
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

let dummy: Promise<string> | null = null;

/**
 * Burns the same CPU as a real verification. Called when the user doesn't
 * exist so response timing can't be used to enumerate accounts.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummy ??= hashPassword("stormcentral-timing-equaliser", { mustRun: true });
  await verifyPassword(password, await dummy);
  return false;
}
