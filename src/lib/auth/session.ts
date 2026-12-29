import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "../db/client";
import { avatarUrl } from "../community";
import { sessions, users } from "../db/schema";
import { deviceOf, MARK_COOKIE, MARK_MINUTES, newDeviceKey, newMark } from "./known-device";

/**
 * Opaque bearer-token sessions (the approach Lucia's authors now recommend
 * hand-rolling): the cookie holds 256 random bits; the DB stores only its
 * SHA-256, so a database leak can't be replayed as live sessions.
 * Sessions slide: any use in the second half of their life extends them.
 */
const SESSION_DAYS = 30;
const DAY = 86_400_000;
// Secure (HTTPS-only) in production. The desktop app's server listens on plain
// http://127.0.0.1 and opts out with SESSION_COOKIE_SECURE=false.
const secureCookie = process.env.NODE_ENV === "production" && process.env.SESSION_COOKIE_SECURE !== "false";
// `__Host-` binds the cookie to this exact origin, HTTPS-only, path=/.
export const SESSION_COOKIE = secureCookie ? "__Host-sc_session" : "sc_session";

/** A small cookie of the same kind for the minutes somebody is on the way through a sign-in. Null: takes it away. */
export async function setBriefCookie(name: string, value: string | null, minutes = 0) {
  (await cookies()).set(briefCookie(name), value ?? "", { httpOnly: true, secure: secureCookie, sameSite: "lax", path: "/", maxAge: value === null ? 0 : minutes * 60 });
}
export const readBriefCookie = async (name: string) => (await cookies()).get(briefCookie(name))?.value || undefined;
const briefCookie = (name: string) => (secureCookie ? `__Host-${name}` : name);

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  /** Listed in MODERATORS or made a moderator in the app, and not suspended: sees the moderation queue and can act on it. */
  moderator: boolean;
  /** Set while a moderator has suspended the account. */
  suspendedUntil: number | null;
}

const usernames = (value: string | undefined) => (value ?? "").split(",").map((u) => u.trim().toLowerCase()).filter(Boolean);

/** Moderators are named by username in the MODERATORS environment variable (comma-separated). */
export function isModerator(username: string) {
  return usernames(process.env.MODERATORS).includes(username.toLowerCase());
}

/** The project's official account, badged as Developer unless DEVELOPERS says otherwise. */
const DEFAULT_DEVELOPERS = "StormCentral_Official";

/** Accounts shown with the Developer badge: DEVELOPERS (comma-separated usernames). */
export function isDeveloper(username: string) {
  return usernames(process.env.DEVELOPERS ?? DEFAULT_DEVELOPERS).includes(username.toLowerCase());
}

/** Spotters given the Trusted Spotter rank by hand, whatever their confirmations. */
const GRANTED_TRUSTED_SPOTTERS = "zenitsu132";

/**
 * Accounts that rank at least Trusted Spotter (badge and profile)
 * however few confirmations they have: the ones granted here, plus
 * TRUSTED_SPOTTERS (comma-separated usernames).
 */
export function isTrustedSpotter(username: string) {
  return usernames(`${GRANTED_TRUSTED_SPOTTERS},${process.env.TRUSTED_SPOTTERS ?? ""}`).includes(username.toLowerCase());
}

/** Spotters who may issue WarnGen warnings, named in WARNGEN_ISSUERS (comma-separated); moderators give the role in the app too. */
export function isWarnGenIssuer(username: string) {
  return usernames(process.env.WARNGEN_ISSUERS).includes(username.toLowerCase());
}

/**
 * Roles come with these usernames, so nobody can sign up as one: not on a fresh
 * database, and not after the account that had it is deleted.
 */
export const isReservedUsername = (username: string) => isModerator(username) || isDeveloper(username) || isWarnGenIssuer(username) || isTrustedSpotter(username);

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function setCookie(token: string, expiresAt: number) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

/**
 * Signs somebody in, if what lets them in still does. Checking it takes a while, longer in a line, and meanwhile the
 * account may have been taken back: so it's asked for in the statement that writes. False then. `still`: the password
 * hash that was checked, which doesn't let anybody in while it's paused (lib/auth/codes.ts), or a condition on the row of
 * `users`; left out for an account that was made just now.
 */
export async function createSession(userId: string, still?: string | SQL): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_DAYS * DAY;
  const db = await getDb();
  const id = hashToken(token);
  if (still === undefined) await db.insert(sessions).values({ id, userId, expiresAt, createdAt: now });
  else {
    const lets = and(eq(users.id, userId), ...(typeof still === "string" ? [eq(users.passwordHash, still), isNull(users.pausedAt)] : [still]));
    const row = { id: sql<string>`${id}`.as("id"), userId: users.id, expiresAt: sql<number>`${expiresAt}`.as("expires_at"), createdAt: sql<number>`${now}`.as("created_at") };
    const made = await db.insert(sessions).select(db.select(row).from(users).where(lets)).returning({ id: sessions.id });
    if (!made.length) return false;
  }
  await setCookie(token, expiresAt);
  await markDevice(userId);
  // Opportunistic cleanup of this user's expired sessions.
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, now)));
  return true;
}

/** This browser was in this account: remembered for asking for mails, see known-device.ts. */
async function markDevice(userId: string) {
  const [user] = await (await getDb())
    .update(users)
    .set({ deviceKey: sql`COALESCE(${users.deviceKey}, ${newDeviceKey()})` })
    .where(eq(users.id, userId))
    .returning({ key: users.deviceKey });
  const mark = await readBriefCookie(MARK_COOKIE);
  if (user?.key) await setBriefCookie(MARK_COOKIE, deviceOf(mark, user.key) ? mark! : newMark(user.key), MARK_MINUTES);
}

/**
 * Resolve the current user. Pass `{ refresh: true }` from route handlers
 * (which may set cookies) to slide the expiry; Server Components can't.
 */
export async function getSessionUser(opts: { refresh?: boolean } = {}): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 128) return null;
  const db = await getDb();
  const id = hashToken(token);
  const [row] = await db
    .select({
      expiresAt: sessions.expiresAt,
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarHue: users.avatarHue,
      avatarMediaId: users.avatarMediaId,
      suspendedUntil: users.suspendedUntil,
      // Made a moderator in the app (lib/server/roles-repo.ts), read fresh each time so taking it away works at once.
      grantedModerator: sql<number>`EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = ${users.id} AND r.role = 'moderator')`,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, id))
    .limit(1);
  if (!row) return null;
  const now = Date.now();
  if (row.expiresAt <= now) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  if (opts.refresh && row.expiresAt - now < (SESSION_DAYS / 2) * DAY) {
    const expiresAt = now + SESSION_DAYS * DAY;
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
    await setCookie(token, expiresAt);
  }
  // Signed in since before browsers were marked.
  if (opts.refresh && !(await readBriefCookie(MARK_COOKIE))) await markDevice(row.id);
  const suspendedUntil = row.suspendedUntil != null && row.suspendedUntil > now ? row.suspendedUntil : null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    avatarHue: row.avatarHue,
    avatarUrl: avatarUrl(row.avatarMediaId),
    // A suspended moderator has no moderator powers (and so can't lift their own suspension).
    moderator: (isModerator(row.username) || Number(row.grantedModerator) === 1) && suspendedUntil == null,
    suspendedUntil,
  };
}

/** This browser's session, as a condition on the account: it's still there, and it's that account's. */
export async function whileSignedIn(userId: string): Promise<SQL> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  return sql`EXISTS (SELECT 1 FROM sessions s WHERE s.id = ${hashToken(token)} AND s.user_id = ${userId})`;
}

/** An account without a password shows that it's still the same person by having signed in just now. */
const JUST_NOW_MS = 10 * 60_000;
export async function signedInJustNow(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 128) return false;
  const [row] = await (await getDb()).select({ createdAt: sessions.createdAt }).from(sessions).where(eq(sessions.id, hashToken(token))).limit(1);
  return !!row && Date.now() - row.createdAt < JUST_NOW_MS;
}

/** Signs the account out everywhere but in this browser: when a way in is taken away, whoever came by it goes too. */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  await (await getDb()).delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, hashToken(token))));
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await getDb()).delete(sessions).where(eq(sessions.id, hashToken(token)));
  // As it was set: a browser takes a `__Host-` cookie away only from an answer with the same Secure and path.
  jar.set(SESSION_COOKIE, "", { httpOnly: true, secure: secureCookie, sameSite: "lax", path: "/", maxAge: 0 });
}
