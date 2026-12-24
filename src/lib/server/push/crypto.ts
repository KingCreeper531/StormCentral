/** Web push: a message only the phone can read (RFC 8291), and the note that says who sends it (RFC 8292). */
import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes, sign } from "node:crypto";
import type { PushKeys } from "./keys";

const CURVE = "prime256v1";
const hkdf = (secret: Buffer, salt: Buffer, info: string | Buffer, length: number) => Buffer.from(hkdfSync("sha256", secret, salt, info, length));

/** `p256dh` and `auth` are the phone's. The last two are only given to check this against the example in the RFC. */
export function encrypt(text: string | Buffer, p256dh: Buffer, auth: Buffer, salt = randomBytes(16), ownKey?: Buffer): Buffer {
  const own = createECDH(CURVE);
  if (ownKey) own.setPrivateKey(ownKey);
  else own.generateKeys();
  const sender = own.getPublicKey();
  const secret = hkdf(own.computeSecret(p256dh), auth, Buffer.concat([Buffer.from("WebPush: info\0"), p256dh, sender]), 32);
  const cipher = createCipheriv("aes-128-gcm", hkdf(secret, salt, "Content-Encoding: aes128gcm\0", 16), hkdf(secret, salt, "Content-Encoding: nonce\0", 12));
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  // The 2 marks the last (and only) record.
  return Buffer.concat([salt, recordSize, Buffer.from([sender.length]), sender, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

/** Whether these are a phone's public key and secret: 65 bytes that are a point on the curve, and 16. */
export function validPhoneKeys(p256dh: string, auth: string): boolean {
  const key = Buffer.from(p256dh, "base64url");
  if (key.length !== 65 || key[0] !== 4 || Buffer.from(auth, "base64url").length !== 16) return false;
  try {
    ECDH.convertKey(key, CURVE);
    return true;
  } catch {
    return false;
  }
}

const HOURS = 3_600_000;

/** The Authorization header for each push service, signed once and used for eleven of the twelve hours it is good for. */
export function vapid({ publicKey, privateKey, contact }: PushKeys) {
  const k = publicKey.toString("base64url");
  const key = createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", x: publicKey.subarray(1, 33).toString("base64url"), y: publicKey.subarray(33).toString("base64url"), d: privateKey.toString("base64url") },
  });
  const signed = new Map<string, { header: string; until: number }>();
  return (origin: string, now: number): string => {
    const have = signed.get(origin);
    if (have && now < have.until) return have.header;
    const claims = { aud: origin, exp: Math.floor((now + 12 * HOURS) / 1000), sub: contact };
    const body = [{ typ: "JWT", alg: "ES256" }, claims].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
    const header = `vapid t=${body}.${sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${k}`;
    signed.set(origin, { header, until: now + 11 * HOURS });
    return header;
  };
}
