/**
 * The settings that turn warnings for closed phones on. vps/setup.sh makes the keys once, on our own server only:
 *
 *   PUSH_PUBLIC_KEY, PUSH_PRIVATE_KEY   what push services know us by. A phone's registration belongs to them, so with
 *                                       new ones every phone has to register again.
 *   PUSH_WATCH                          "record": watch, write down how late warnings arrive, and send nothing.
 *                                       "send": wake phones. Anything else: off.
 *   PUSH_WEB                            "on": browsers may register too, and the website offers it. Anything else: off.
 *   PUSH_MAX_PHONES                     how many phones and browsers may register (50 when not set). Anybody can make
 *                                       some up; registrations.ts and the route say what limits that.
 *   PUSH_CONTACT                        where a push service can read who we are (a web or mailto: address)
 *   STATE_DIRECTORY                     where the watcher remembers what it told about (systemd sets it)
 */
import { createECDH } from "node:crypto";
import path from "node:path";

export interface PushKeys {
  publicKey: Buffer;
  privateKey: Buffer;
  contact: string;
}

export type PushMode = "off" | "record" | "send";

type Env = Record<string, string | undefined>;

/** Our keys, or null when they aren't set or don't belong together. */
export function pushKeys(env: Env = process.env): PushKeys | null {
  const [publicKey, privateKey] = [env.PUSH_PUBLIC_KEY, env.PUSH_PRIVATE_KEY].map((key) => Buffer.from(key ?? "", "base64url")) as [Buffer, Buffer];
  if (!publicKey.length || !privateKey.length || privateKey.length > 32) return null;
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(privateKey);
    if (!pair.getPublicKey().equals(publicKey)) return null;
  } catch {
    return null;
  }
  // One that begins with zeros can have been written without them.
  return { publicKey, privateKey: Buffer.concat([Buffer.alloc(32 - privateKey.length), privateKey]), contact: env.PUSH_CONTACT || "https://www.stormcentralwx.com" };
}

/** The backup copy on Vercel never sends, whatever it is set to: two watchers would wake everybody twice. */
export function pushMode(env: Env = process.env): PushMode {
  if (!ownServer(env) || (env.PUSH_WATCH !== "record" && env.PUSH_WATCH !== "send") || !pushKeys(env)) return "off";
  return env.PUSH_WATCH;
}

/** Whether browsers can register and are sent anything: a trial with the Android app doesn't have to open it to everybody. */
export const pushWeb = (env: Env = process.env) => env.PUSH_WEB === "on" && pushMode(env) === "send";

export const pushMost = (env: Env = process.env) => (/^\d+$/.test(env.PUSH_MAX_PHONES ?? "") ? Number(env.PUSH_MAX_PHONES) : 50);

/** Whether this is our own server: the backup copy on Vercel has no list of phones, and `next build` starts servers of its own. */
export const ownServer = (env: Env = process.env) => !env.VERCEL && env.NEXT_PHASE !== "phase-production-build";

export const pushFolder = (env: Env = process.env) => env.STATE_DIRECTORY?.split(":")[0] || path.resolve("data/push");

/** Stand-ins for the weather service and the push service, for trying it all out. Never in a real one. */
export const pushTest = (env: Env = process.env) => (env.NODE_ENV === "production" ? {} : { weather: env.PUSH_TEST_WEATHER, service: env.PUSH_TEST_SERVICE });
