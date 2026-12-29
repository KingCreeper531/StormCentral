import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { identities, passkeys, passwordResets, sessions, signInCodes, users } from "../db/schema";

/** Reset links work once, for 30 minutes. */
export const RESET_MINUTES = 30;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** New single-use token for `userId`. Earlier ones go on working until one is used (setPassword): otherwise whoever asks for one by somebody's address could end theirs. */
export async function createResetToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const db = await getDb();
  await db.insert(passwordResets).values({ id: hash(token), userId, expiresAt: now + RESET_MINUTES * 60_000, createdAt: now });
  return token;
}

/** The user a valid token belongs to, or null. Taken away and looked at in one statement: used twice at the same moment, it works once. */
export async function consumeResetToken(token: string): Promise<string | null> {
  if (!token || token.length > 128) return null;
  const db = await getDb();
  const now = Date.now();
  const [row] = await db.delete(passwordResets).where(eq(passwordResets.id, hash(token))).returning({ userId: passwordResets.userId, expiresAt: passwordResets.expiresAt });
  await db.delete(passwordResets).where(lt(passwordResets.expiresAt, now));
  return row && row.expiresAt > now ? row.userId : null;
}

export interface NewPassword {
  /** The password that was checked for this, if one was. Not while it's paused (codes.ts): that's answered first. */
  instead?: string;
  /** What else has to hold when it's written: a condition on the row of `users`. */
  still?: SQL;
  /** In place of one that is paused (codes.ts): a provider that confirmed the account's own address came after that, and stays. */
  paused?: boolean;
  /** Providers and devices go too, as with a reset: somebody else may have come by one. */
  alone?: boolean;
}

/**
 * A new password, and with it nobody is signed in any more. All of it or nothing. `instead`: the password that was
 * checked for this, if one was. When that isn't the account's any more, somebody reset or changed it while this was
 * under way, and theirs stays: false.
 *
 * Without one it's a reset, by who has the mailbox: it's the only way in from now on, no other mailed link or code works
 * and no provider or device opens the account. A change in Settings leaves the mails alone, and the others unless it's asked for (`alone`): a link only ever goes to the owner's mailbox, and a thief who knows
 * the password could otherwise change it again and again, and keep the owner out for good.
 */
export async function setPassword(userId: string, passwordHash: string, { instead, still, paused, alone = instead === undefined }: NewPassword = {}): Promise<boolean> {
  const db = await getDb();
  const mine = and(eq(users.id, userId), ...(instead === undefined ? [] : [eq(users.passwordHash, instead), isNull(users.pausedAt)]), ...(still ? [still] : []), ...(paused ? [isNotNull(users.pausedAt)] : []));
  // Every hash has a salt of its own, so an account with this one has just got it here.
  const done = sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${userId} AND u.password_hash = ${passwordHash})`;
  const [changed] = await db.batch([
    db.update(users).set({ passwordHash, ...(alone && { deviceKey: null }), ...(instead === undefined && { pausedAt: null, emailConfirmedAt: sql`COALESCE(${users.emailConfirmedAt}, ${Date.now()})` }) }).where(mine).returning({ id: users.id }),
    ...(alone ? [db.delete(identities).where(and(eq(identities.userId, userId), done, ...(paused ? [sql`lower(${identities.email}) <> (SELECT lower(u.email) FROM users u WHERE u.id = ${userId})`] : [])))] : []),
    ...(alone ? [db.delete(passkeys).where(and(eq(passkeys.userId, userId), done))] : []),
    db.delete(sessions).where(and(eq(sessions.userId, userId), done)),
    ...(instead === undefined ? [db.delete(passwordResets).where(and(eq(passwordResets.userId, userId), done)), db.delete(signInCodes).where(and(eq(signInCodes.userId, userId), done))] : []),
  ]);
  return changed.length > 0;
}
