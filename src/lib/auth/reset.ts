import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { identities, passwordResets, sessions, users } from "../db/schema";

/** Reset links work once, for 30 minutes. */
export const RESET_MINUTES = 30;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** New single-use token for `userId`; earlier unused ones stop working. */
export async function createResetToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const db = await getDb();
  await db.delete(passwordResets).where(eq(passwordResets.userId, userId));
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

/**
 * A new password, and with it nobody is signed in any more. All of it or nothing. `instead`: the password that was
 * checked for this, if one was. When that isn't the account's any more, somebody reset or changed it while this was
 * under way, and theirs stays: false.
 *
 * Without one it's a reset: it's the only way in from now on, no other mailed link works and no provider opens the
 * account. A change in Settings leaves them alone: a link only
 * ever goes to the owner's mailbox, and a thief who knows the password could otherwise change it again and again, and
 * keep the owner out for good.
 */
export async function setPassword(userId: string, passwordHash: string, instead?: string): Promise<boolean> {
  const db = await getDb();
  const mine = and(eq(users.id, userId), ...(instead === undefined ? [] : [eq(users.passwordHash, instead)]));
  // Every hash has a salt of its own, so an account with this one has just got it here.
  const done = sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${userId} AND u.password_hash = ${passwordHash})`;
  const [changed] = await db.batch([
    db.update(users).set({ passwordHash }).where(mine).returning({ id: users.id }),
    ...(instead === undefined ? [db.delete(identities).where(and(eq(identities.userId, userId), done))] : []),
    db.delete(sessions).where(and(eq(sessions.userId, userId), done)),
    ...(instead === undefined ? [db.delete(passwordResets).where(and(eq(passwordResets.userId, userId), done))] : []),
  ]);
  return changed.length > 0;
}
