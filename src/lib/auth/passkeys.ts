import "server-only";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { and, eq, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/client";
import { passkeyChallenges, passkeys, users } from "../db/schema";
import { NO_PASSWORD } from "./identities";
import { readBriefCookie } from "./session";

/**
 * Signing in with a face, finger or PIN ("passkeys"): the device keeps a key and signs what we ask it to. We only ever
 * have the other half, so there's nothing here to steal, and a page that isn't ours can't ask for it.
 */

/** The name keys are made for. The whole domain, so that they'd open the app at another address of ours too; what we accept still comes from the app's own alone. */
const DOMAINS: Record<string, string> = { "app.stormcentralwx.com": "stormcentralwx.com" };

export interface PasskeyConfig {
  /** The one address answers are accepted from. */
  origin: string;
  rpID: string;
}
/** Null where browsers wouldn't do it: they want https and a name, or this computer itself. */
export function passkeyConfig(): PasskeyConfig | null {
  let url: URL;
  try {
    url = new URL(process.env.PUBLIC_SITE_URL?.trim() ?? "");
  } catch {
    return null;
  }
  const { hostname, protocol, origin } = url;
  if (!(protocol === "https:" ? /[a-z]/i.test(hostname.split(".").at(-1)!) && !hostname.startsWith("[") : protocol === "http:" && hostname === "localhost")) return null;
  return { origin, rpID: DOMAINS[hostname] ?? hostname };
}

/**
 * Whether this server has them at all (PASSKEYS): not unless it says "on", or "try", when only browsers that opened
 * /login?try=passkeys have them. That's for trying them with real devices at the real address, the only one they work at.
 */
export function passkeyMode(): "off" | "try" | "on" {
  const mode = process.env.PASSKEYS?.trim().toLowerCase();
  return mode === "on" || mode === "try" ? mode : "off";
}
export const TRY_COOKIE = "sc_try";

/** For whoever is asking now. Null: as if there were none, on the pages and in every route. */
export async function passkeysHere(): Promise<PasskeyConfig | null> {
  const mode = passkeyMode();
  if (mode === "off" || (mode === "try" && (await readBriefCookie(TRY_COOKIE)) !== "passkeys")) return null;
  return passkeyConfig();
}

export const PASSKEYS_PER_ACCOUNT = 10;
const MINUTE = 60_000;
/** The minute somebody has, and a little for the way here. */
const LASTS_MS = MINUTE + 10_000;
type Why = "in" | "own" | "new";

async function keepChallenge(challenge: string, why: Why, userId: string | null) {
  const now = Date.now();
  const db = await getDb();
  await db.batch([db.delete(passkeyChallenges).where(lt(passkeyChallenges.expiresAt, now)), db.insert(passkeyChallenges).values({ challenge, why, userId, expiresAt: now + LASTS_MS })]);
}
/** What the device says it signed, if we asked for that: taken away as it's looked at, so it's good for one answer. */
async function takeChallenge(clientDataJSON: string, why: Why): Promise<{ challenge: string; userId: string | null } | null> {
  let challenge: unknown;
  try {
    ({ challenge } = JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8")) as { challenge?: unknown });
  } catch {
    return null;
  }
  if (typeof challenge !== "string" || challenge.length > 200) return null;
  const [row] = await (await getDb())
    .delete(passkeyChallenges)
    .where(and(eq(passkeyChallenges.challenge, challenge), eq(passkeyChallenges.why, why)))
    .returning({ userId: passkeyChallenges.userId, expiresAt: passkeyChallenges.expiresAt });
  return row && row.expiresAt > Date.now() ? { challenge, userId: row.userId } : null;
}

/** As the browser writes them. What's inside is checked by the library; here only that it's of the right kind and size. */
const b64 = (max: number) => z.string().min(1).max(max).regex(/^[\w-]+$/);
const common = { id: b64(1400), rawId: b64(1400), type: z.literal("public-key"), clientExtensionResults: z.record(z.string(), z.unknown()).default({}), authenticatorAttachment: z.string().max(40).optional() };
export const assertionSchema = z.object({ ...common, response: z.object({ clientDataJSON: b64(4000), authenticatorData: b64(4000), signature: b64(12_000), userHandle: b64(200).optional() }) });
export const newKeySchema = z.object({ ...common, response: z.object({ clientDataJSON: b64(4000), attestationObject: b64(40_000), transports: z.array(z.string().max(20)).max(10).default([]) }) });

/** Whoever it is, the device shows the accounts it has keys for. */
export async function askToSignIn({ rpID }: PasskeyConfig) {
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: MINUTE });
  await keepChallenge(options.challenge, "in", null);
  return options;
}

/** `late`: not an answer to what was asked in the last minute. `unknown`: a key we don't have (any more). `no`: it doesn't fit. */
export type Opened = { userId: string; id: string } | "late" | "unknown" | "no";

export async function openWith({ origin, rpID }: PasskeyConfig, response: z.infer<typeof assertionSchema>): Promise<Opened> {
  const asked = await takeChallenge(response.response.clientDataJSON, "in");
  if (!asked) return "late";
  const db = await getDb();
  const [key] = await db.select().from(passkeys).where(eq(passkeys.id, response.id)).limit(1);
  if (!key) return "unknown";
  // Which account the device thinks it is.
  const handle = response.response.userHandle;
  if (!handle || Buffer.from(handle, "base64url").toString("utf8") !== key.userId) return "no";
  let counter: number;
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response: response as AuthenticationResponseJSON,
      expectedChallenge: asked.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: key.counter },
      requireUserVerification: true,
    });
    if (!verified) return "no";
    counter = authenticationInfo.newCounter;
  } catch (err) {
    console.warn(`[passkey] refused: ${err instanceof Error ? err.message : err}`);
    return "no";
  }
  // As it was looked at: a copy of the key that signs at the same moment isn't let in beside it.
  const used = await db
    .update(passkeys)
    .set({ counter, usedAt: Date.now() })
    .where(and(eq(passkeys.id, key.id), eq(passkeys.counter, key.counter)))
    .returning({ id: passkeys.id });
  return used.length ? { userId: key.userId, id: key.id } : "no";
}

/** That key still opens that account, and nothing about it waits for an answer (codes.ts): for createSession. */
export const keyOpens = (id: string) => and(isNull(users.pausedAt), sql`EXISTS (SELECT 1 FROM passkeys k WHERE k.id = ${id} AND k.user_id = ${users.id})`)!;

/** Asks the device for a new key. `user`: an account, or the one that will be. */
export async function askForKey({ rpID }: PasskeyConfig, why: "own" | "new", user: { id: string; username: string }) {
  const have = why === "own" ? await (await getDb()).select({ id: passkeys.id, transports: passkeys.transports }).from(passkeys).where(eq(passkeys.userId, user.id)) : [];
  const options = await generateRegistrationOptions({
    rpName: "Storm Central",
    rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.username,
    userDisplayName: user.username,
    timeout: MINUTE,
    attestationType: "none",
    // One a device already has isn't made twice.
    excludeCredentials: have.map((k) => ({ id: k.id, transports: JSON.parse(k.transports) as AuthenticatorTransport[] })),
    // The key brings its account with it, so nobody types a name.
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    preferredAuthenticatorType: "localDevice",
  });
  await keepChallenge(options.challenge, why, user.id);
  return options;
}

export interface NewKey {
  /** Whose it was asked for. */
  userId: string;
  id: string;
  publicKey: Buffer;
  counter: number;
  transports: string;
}
/** The key a device made, if it's the answer to what was asked. Null: it isn't, or it came too late. */
export async function readKey({ origin, rpID }: PasskeyConfig, why: "own" | "new", response: z.infer<typeof newKeySchema>): Promise<NewKey | null> {
  const asked = await takeChallenge(response.response.clientDataJSON, why);
  if (!asked?.userId) return null;
  try {
    const { verified, registrationInfo } = await verifyRegistrationResponse({ response: response as RegistrationResponseJSON, expectedChallenge: asked.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!verified) return null;
    const { credential } = registrationInfo;
    return { userId: asked.userId, id: credential.id, publicKey: Buffer.from(credential.publicKey), counter: credential.counter, transports: JSON.stringify(response.response.transports) };
  } catch (err) {
    console.warn(`[passkey] refused: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

/** One more key for an account, if what allowed it still holds when it's written, nothing waits for an answer, and there's room. */
export async function addKey(key: NewKey, name: string, still: SQL): Promise<boolean> {
  const db = await getDb();
  const now = Date.now();
  const time = (as: string) => sql<number>`${now}`.as(as);
  const fields = {
    id: sql<string>`${key.id}`.as("id"),
    userId: users.id,
    publicKey: sql<Buffer>`${key.publicKey}`.as("public_key"),
    counter: sql<number>`${key.counter}`.as("counter"),
    transports: sql<string>`${key.transports}`.as("transports"),
    name: sql<string>`${name}`.as("name"),
    createdAt: time("created_at"),
    usedAt: time("used_at"),
  };
  const room = sql`(SELECT count(*) FROM passkeys k WHERE k.user_id = ${users.id}) < ${PASSKEYS_PER_ACCOUNT}`;
  const made = await db
    .insert(passkeys)
    .select(db.select(fields).from(users).where(and(eq(users.id, key.userId), isNull(users.pausedAt), still, room)))
    .returning({ id: passkeys.id });
  return made.length > 0;
}

/** A new account that only this key opens. Both or neither; throws where a name or address is taken (isClash). Its address isn't confirmed: the first code by email asks (codes.ts). */
export async function createWithKey(key: NewKey, name: string, account: { username: string; email: string; avatarHue: number }) {
  const db = await getDb();
  const now = Date.now();
  const { userId, ...rest } = key;
  await db.batch([
    db.insert(users).values({ ...account, id: userId, displayName: account.username, passwordHash: NO_PASSWORD, createdAt: now, passkeyOfferedAt: now }),
    db.insert(passkeys).values({ ...rest, userId, name, createdAt: now, usedAt: now }),
  ]);
}

/** Takes a key away, unless it's the last way in: asked and done in one step, so that two requests can't take two. */
export async function removeKey(userId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const another = or(
    sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${userId} AND u.password_hash <> ${NO_PASSWORD})`,
    sql`EXISTS (SELECT 1 FROM identities i WHERE i.user_id = ${userId})`,
    sql`(SELECT count(*) FROM passkeys k WHERE k.user_id = ${userId}) > 1`,
  );
  const gone = await db
    .delete(passkeys)
    .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId), another))
    .returning({ id: passkeys.id });
  return gone.length > 0;
}

/** Whether to offer one now: an account with a password that has none, and wasn't offered one before. */
export async function mayOffer(userId: string): Promise<boolean> {
  const [user] = await (await getDb())
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.passkeyOfferedAt), isNull(users.pausedAt), ne(users.passwordHash, NO_PASSWORD), sql`NOT EXISTS (SELECT 1 FROM passkeys k WHERE k.user_id = ${userId})`))
    .limit(1);
  return !!user;
}
export const wasOffered = async (userId: string) => void (await (await getDb()).update(users).set({ passkeyOfferedAt: Date.now() }).where(eq(users.id, userId)));

/** What somebody will know the device by: "Safari, iPhone". */
export function deviceName(agent: string | null): string {
  const ua = agent ?? "";
  const on = (/iPhone|iPad/.exec(ua) ?? [])[0] ?? (/Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "Chromebook" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null);
  const by = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser\//.test(ua) ? "Samsung Internet" : /Firefox\/|FxiOS\//.test(ua) ? "Firefox" : /Chrome\/|CriOS\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  return [by, on].filter(Boolean).join(", ") || "Device";
}
