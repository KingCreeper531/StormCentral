import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { identities, passkeys, pendingSignIns, users } from "../db/schema";

/**
 * Other ways into an account than its password: today Google. Whose it is comes from the provider's own number for the
 * person (`subject`), never from an email address, which may not be confirmed here.
 */
export type Provider = "google";

/** No password: users.password_hash is empty, which no password ever matches (password.ts). */
export const NO_PASSWORD = "";

export interface Person {
  subject: string;
  email: string;
}

/** The account a provider's person opens, and that they were here. */
export async function accountOf(provider: Provider, subject: string): Promise<string | null> {
  const db = await getDb();
  const mine = and(eq(identities.provider, provider), eq(identities.subject, subject));
  const [row] = await db.select({ userId: identities.userId }).from(identities).where(mine).limit(1);
  if (row) await db.update(identities).set({ usedAt: Date.now() }).where(mine);
  return row?.userId ?? null;
}

const row = (provider: Provider, { subject, email }: Person, userId: string, now = Date.now()) => ({ provider, subject, email, userId, createdAt: now, usedAt: now });
export const isClash = (err: unknown) => /unique|primary key/i.test(`${err} ${(err as { cause?: unknown })?.cause}`);

/** That person still opens that account: for createSession. While its old ways in are paused, only one with its own address does. */
export const stillOpens = (provider: Provider, subject: string) => sql`EXISTS (SELECT 1 FROM identities i WHERE i.provider = ${provider} AND i.subject = ${subject} AND i.user_id = ${users.id} AND (${users.pausedAt} IS NULL OR lower(i.email) = lower(${users.email})))`;

/**
 * Lets a person of a provider's into an account, if what allowed it still holds when it's written: the password that was
 * checked, or a condition on the row of `users`. False too when they open another account already, or this one has
 * another of that provider's.
 */
export async function joinAccount(provider: Provider, { subject, email }: Person, userId: string, still: { passwordHash: string } | SQL): Promise<boolean> {
  const db = await getDb();
  const now = Date.now();
  const text = (v: string, as: string) => sql<string>`${v}`.as(as);
  const time = (as: string) => sql<number>`${now}`.as(as);
  const lets = and(eq(users.id, userId), ...("passwordHash" in still ? [eq(users.passwordHash, still.passwordHash), isNull(users.pausedAt)] : [still]));
  const fields = { provider: text(provider, "provider"), subject: text(subject, "subject"), userId: users.id, email: text(email, "email"), createdAt: time("created_at"), usedAt: time("used_at") };
  try {
    const made = await db.insert(identities).select(db.select(fields).from(users).where(lets)).returning({ userId: identities.userId });
    if (!made.length) return false;
    // The provider confirmed the account's own address.
    await db.update(users).set({ emailConfirmedAt: now }).where(and(eq(users.id, userId), eq(users.email, email), isNull(users.emailConfirmedAt)));
    return true;
  } catch (err) {
    if (!isClash(err)) throw err;
    return (await accountOf(provider, subject)) === userId;
  }
}

/** A new account that only the provider's person opens. Both or neither; throws where a name, address or person is taken (isClash). */
export async function createAccount(provider: Provider, person: Person, account: { id: string; username: string; displayName: string; avatarHue: number }) {
  const db = await getDb();
  const now = Date.now();
  await db.batch([db.insert(users).values({ ...account, email: person.email, passwordHash: NO_PASSWORD, createdAt: now, emailConfirmedAt: now }), db.insert(identities).values(row(provider, person, account.id, now))]);
}

export interface WaysIn {
  password: boolean;
  /** `since`: when it was joined, epoch ms. */
  google: { email: string; since: number } | null;
  /** Devices that open it with a face, finger or PIN; times in epoch ms. */
  passkeys: { id: string; name: string; since: number; used: number }[];
  /** All of them wait until whoever has the mailbox says whether they're theirs (lib/auth/codes.ts). */
  paused: boolean;
}
export async function waysIn(userId: string): Promise<WaysIn> {
  const db = await getDb();
  const [[user], [google], keys] = await Promise.all([
    db.select({ hash: users.passwordHash, pausedAt: users.pausedAt }).from(users).where(eq(users.id, userId)).limit(1),
    db.select({ email: identities.email, since: identities.createdAt }).from(identities).where(and(eq(identities.userId, userId), eq(identities.provider, "google"))).limit(1),
    db.select({ id: passkeys.id, name: passkeys.name, since: passkeys.createdAt, used: passkeys.usedAt }).from(passkeys).where(eq(passkeys.userId, userId)).orderBy(desc(passkeys.usedAt)),
  ]);
  return { password: !!user && user.hash !== NO_PASSWORD, google: google ?? null, passkeys: keys, paused: user?.pausedAt != null };
}

/** Takes a provider away from an account, unless it's the only way in: asked and done in one step, so that two requests can't take both. */
export async function leaveProvider(provider: Provider, userId: string): Promise<boolean> {
  const gone = await (await getDb())
    .delete(identities)
    .where(
      and(
        eq(identities.provider, provider),
        eq(identities.userId, userId),
        sql`(EXISTS (SELECT 1 FROM users u WHERE u.id = ${userId} AND u.password_hash <> ${NO_PASSWORD}) OR EXISTS (SELECT 1 FROM passkeys k WHERE k.user_id = ${userId}) OR EXISTS (SELECT 1 FROM identities o WHERE o.user_id = ${userId} AND o.provider <> ${provider}))`,
      ),
    )
    .returning({ userId: identities.userId });
  return gone.length > 0;
}

/* ── Known to a provider, but not here yet: chooses a name, or shows that an account with that address is theirs ── */

/** Long enough to look for a mail about a new password in between. */
export const PENDING_MINUTES = 60;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface Pending extends Person {
  provider: Provider;
  next: string;
}

/** Remembers who a provider said it is. What comes back is for that browser alone. */
export async function keepPending(p: Pending, token = randomBytes(32).toString("base64url"), minutes = PENDING_MINUTES): Promise<string> {
  const now = Date.now();
  const db = await getDb();
  await db.delete(pendingSignIns).where(lt(pendingSignIns.expiresAt, now));
  await db.insert(pendingSignIns).values({ ...p, id: hash(token), expiresAt: now + minutes * 60_000 });
  return token;
}

export async function readPending(token: string | undefined): Promise<Pending | null> {
  if (!token || token.length > 128) return null;
  const [found] = await (await getDb())
    .select({ provider: pendingSignIns.provider, subject: pendingSignIns.subject, email: pendingSignIns.email, next: pendingSignIns.next })
    .from(pendingSignIns)
    .where(and(eq(pendingSignIns.id, hash(token)), gt(pendingSignIns.expiresAt, Date.now())))
    .limit(1);
  return found ? { ...found, provider: found.provider as Provider } : null;
}

/** True for the one that took it away. */
export async function dropPending(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const gone = await (await getDb()).delete(pendingSignIns).where(eq(pendingSignIns.id, hash(token))).returning({ id: pendingSignIns.id });
  return gone.length > 0;
}
