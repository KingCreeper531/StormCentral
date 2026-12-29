import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { sessions, signInCodes, users } from "../db/schema";
import { sameText } from "./google";
import { NO_PASSWORD, waysIn } from "./identities";
import { readBriefCookie, setBriefCookie, whileSignedIn } from "./session";

/**
 * Signing in with six digits from a mail. They work once, for ten minutes, for five tries, and only in the browser that
 * asked: its cookie has a token, and the digits are kept hashed together with it, so neither the database nor somebody
 * who reads them over a shoulder can do anything with one half.
 */
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
const COOKIE = "sc_code";
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const codeHash = (token: string, code: string) => sha(`${token}:${code}`);

/** This browser asked for a code, and its last one is over. The row is there before it's known whether anybody has that name, so nothing tells. */
export async function expectCode(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const db = await getDb();
  const before = await readBriefCookie(COOKIE);
  await db.batch([db.delete(signInCodes).where(or(lt(signInCodes.expiresAt, now), eq(signInCodes.id, sha(before ?? "")))), db.insert(signInCodes).values({ id: sha(token), userId: null, codeHash: "", tries: 0, expiresAt: now + CODE_MINUTES * 60_000 })]);
  await setBriefCookie(COOKIE, token, CODE_MINUTES);
  return token;
}

/**
 * The digits that let that browser into the account. Those another browser waits for go on working: names are public, and
 * whoever asks for a code by one could otherwise end the one its owner is typing. Each has five tries of its own.
 */
export async function makeCode(token: string, userId: string): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const id = sha(token);
  await (await getDb()).update(signInCodes).set({ userId, codeHash: codeHash(token, code) }).where(eq(signInCodes.id, id));
  return code;
}

/** `over`: no code is waited for here, it has run out, or that was the last try. */
export type Checked = { userId: string } | "wrong" | "over";

/**
 * Looks at the digits, and with the right ones the address is known to be its owner's. Nobody had confirmed it before the
 * first time, so whoever made the account may be somebody else: they're signed out, and what they came in with waits
 * until the owner says whether it was theirs (`answer`).
 */
export async function checkCode(code: string): Promise<Checked> {
  const token = await readBriefCookie(COOKIE);
  if (!token || token.length > 128) return "over";
  const db = await getDb();
  const now = Date.now();
  const id = sha(token);
  // Counted in the statement that looks, so that a hundred at the same moment are five tries too.
  const [row] = await db
    .update(signInCodes)
    .set({ tries: sql`${signInCodes.tries} + 1` })
    .where(and(eq(signInCodes.id, id), lt(signInCodes.tries, CODE_TRIES), gt(signInCodes.expiresAt, now)))
    .returning({ userId: signInCodes.userId, codeHash: signInCodes.codeHash, tries: signInCodes.tries });
  if (!row) return "over";
  const given = codeHash(token, code);
  if (!sameText(given, row.codeHash) || !row.userId) return row.tries >= CODE_TRIES ? "over" : "wrong";
  const { userId } = row;
  const live = sql`EXISTS (SELECT 1 FROM sign_in_codes c WHERE c.id = ${id} AND c.code_hash = ${given})`;
  const [, , used] = await db.batch([
    db.delete(sessions).where(and(eq(sessions.userId, userId), live, sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${userId} AND u.email_confirmed_at IS NULL)`)),
    db
      .update(users)
      .set({ emailConfirmedAt: now, deviceKey: null, pausedAt: sql`CASE WHEN ${users.passwordHash} <> ${NO_PASSWORD} OR EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = ${userId}) OR EXISTS (SELECT 1 FROM identities i WHERE i.user_id = ${userId} AND lower(i.email) <> lower(${users.email})) THEN ${now} ELSE NULL END` })
      .where(and(eq(users.id, userId), live, isNull(users.emailConfirmedAt))),
    db.delete(signInCodes).where(and(eq(signInCodes.id, id), eq(signInCodes.codeHash, given))).returning({ id: signInCodes.id }),
  ]);
  if (!used.length) return "over";
  await setBriefCookie(COOKIE, null);
  return { userId };
}

/** The address was shown to be its owner's: for createSession and joinAccount after a right code. */
export const confirmed = isNotNull(users.emailConfirmedAt);

export interface Waiting {
  password: boolean;
  /** Devices it was opened with by a face, finger or PIN. */
  passkeys: string[];
  /** A Google account with another address that was joined before, and waits too. */
  google: string | null;
}
/** What of the account waits for an answer, or null. */
export async function whatWaits(userId: string): Promise<Waiting | null> {
  const ways = await waysIn(userId);
  if (!ways.paused) return null;
  const [user] = await (await getDb()).select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return { password: ways.password, passkeys: ways.passkeys.map((k) => k.name), google: ways.google && ways.google.email.toLowerCase() !== user?.email.toLowerCase() ? ways.google.email : null };
}

/** "It's mine, keep it", from somebody who is signed in: while it waits, only the mailbox or a provider that confirmed the address lets anybody in. */
export async function keepOld(userId: string): Promise<boolean> {
  const kept = await (await getDb())
    .update(users)
    .set({ pausedAt: null })
    .where(and(eq(users.id, userId), await whileSignedIn(userId)))
    .returning({ id: users.id });
  return kept.length > 0;
}
