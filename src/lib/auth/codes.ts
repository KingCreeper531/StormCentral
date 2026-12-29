import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { sessions, signInCodes, users } from "../db/schema";
import { CODES_PER_IP } from "../server/sign-in-limits";
import { sameText } from "./google";
import { NO_PASSWORD, waysIn } from "./identities";
import { readBriefCookie, setBriefCookie, whileSignedIn } from "./session";

/**
 * Signing in with six digits from a mail. They work once, for ten minutes, for five tries, and only in the browser that
 * asked: its cookie has a token, and the digits are kept hashed together with it, so neither the database nor somebody
 * who reads them can do anything with one half.
 */
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
const COOKIE = "sc_code";
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const codeHash = (token: string, code: string) => sha(`${token}:${code}`);

/** This browser's last few questions, the newest first. */
const asked = async () => ((await readBriefCookie(COOKIE)) ?? "").split(".").filter((t) => t && t.length <= 128).slice(0, REMEMBERED);
/** As many as one connection may ask for while a code lasts, and one more: the last code that came goes on working until the next one does. */
const REMEMBERED = CODES_PER_IP + 1;

/** This browser asked for a code. The row is made before the name is looked up, so that it's the same for every name. Returns its questions, the new one first. */
export async function expectCode(): Promise<string[]> {
  // (Short enough for all of them to fit into a cookie.)
  const tokens = [randomBytes(18).toString("base64url"), ...(await asked())].slice(0, REMEMBERED);
  const now = Date.now();
  const db = await getDb();
  await db.batch([db.delete(signInCodes).where(lt(signInCodes.expiresAt, now)), db.insert(signInCodes).values({ id: sha(tokens[0]!), userId: null, codeHash: "", tries: 0, expiresAt: now + CODE_MINUTES * 60_000 })]);
  await setBriefCookie(COOKIE, tokens.join("."), CODE_MINUTES);
  return tokens;
}

/** The digits that let that browser into the account, for its newest question. */
export async function makeCode([token]: string[], userId: string): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await (await getDb()).update(signInCodes).set({ userId, codeHash: codeHash(token!, code) }).where(eq(signInCodes.id, sha(token!)));
  return code;
}

/**
 * The new code is on its way: those this browser had for the same account are over. Not before, or there would be none if
 * the mail can't be sent. What another browser waits for, or this one for another account, goes on working.
 */
export async function endEarlier([, ...before]: string[], userId: string) {
  await (await getDb()).update(signInCodes).set({ codeHash: "" }).where(and(inArray(signInCodes.id, before.map(sha)), eq(signInCodes.userId, userId)));
}

/** `over`: no code is waited for here, it has run out, or that was the last try. */
export type Checked = { userId: string } | "wrong" | "over";

/**
 * Looks at the digits, and with the right ones the address is known to be its owner's. The first time, everybody is
 * signed out, and what opened the account until then waits until the owner says whether it was theirs (`keepOld`).
 */
export async function checkCode(code: string): Promise<Checked> {
  const tokens = await asked();
  if (!tokens.length) return "over";
  const db = await getDb();
  const now = Date.now();
  // Counted in the statement that looks, so that it holds at the same moment too.
  const rows = await db
    .update(signInCodes)
    .set({ tries: sql`${signInCodes.tries} + 1` })
    .where(and(inArray(signInCodes.id, tokens.map(sha)), lt(signInCodes.tries, CODE_TRIES), gt(signInCodes.expiresAt, now)))
    .returning({ id: signInCodes.id, userId: signInCodes.userId, codeHash: signInCodes.codeHash, tries: signInCodes.tries });
  const fits = tokens.flatMap((t) => rows.filter((r) => r.id === sha(t) && r.userId && sameText(codeHash(t, code), r.codeHash)))[0];
  if (!fits?.userId) {
    // By the newest question alone: the same for every name.
    const newest = rows.find((r) => r.id === sha(tokens[0]!));
    return newest && newest.tries < CODE_TRIES ? "wrong" : "over";
  }
  const { id, userId, codeHash: given } = fits;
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

/** "Yes, keep it", from somebody who is signed in: while it waits, only the mailbox or a provider that confirmed the address lets anybody in. */
export async function keepOld(userId: string): Promise<boolean> {
  const kept = await (await getDb())
    .update(users)
    .set({ pausedAt: null })
    .where(and(eq(users.id, userId), await whileSignedIn(userId)))
    .returning({ id: users.id });
  return kept.length > 0;
}
