import { eq, or } from "drizzle-orm";
import { NO_PASSWORD } from "@/lib/auth/identities";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { loginSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";
import { FAILED_PER_ACCOUNT, FAILED_PER_IP, LOGIN_WINDOW_MS, RIGHT_PER_ACCOUNT } from "@/lib/server/sign-in-limits";

export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  // Throttle per IP and per account to blunt both spraying and stuffing. The IP
  // comes first, before the body is read, and a refused IP never reaches the
  // account counters (so can't flood them with made-up names).
  const from = `login-ip:${clientIp(req)}`;
  const ip = await rateLimit(from, FAILED_PER_IP, LOGIN_WINDOW_MS);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400 });
  const { identifier, password } = parsed.data;
  const guesses = `login-acct:${identifier.toLowerCase()}`;
  const acct = await rateLimit(guesses, FAILED_PER_ACCOUNT, LOGIN_WINDOW_MS);
  if (!acct.ok) return tooMany(acct.retryAfterSec);

  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, username: users.username, displayName: users.displayName, passwordHash: users.passwordHash, pausedAt: users.pausedAt })
    .from(users)
    .where(or(eq(users.username, identifier), eq(users.email, identifier.toLowerCase())))
    .limit(1);

  // Right ones on all their devices, again and again, but not without end: each takes its turn in the line and leaves a session.
  const right = user && `login-right:${user.id}`;
  const often = right ? await rateLimit(right, RIGHT_PER_ACCOUNT, LOGIN_WINDOW_MS) : null;
  if (often && !often.ok) return tooMany(often.retryAfterSec);
  const turn = { tries: FAILED_PER_IP - ip.remaining };
  // An account without a password takes as long to say no as one with it, and one that isn't there.
  const ok = user && user.passwordHash !== NO_PASSWORD ? await verifyPassword(password, user.passwordHash, turn) : await verifyAgainstDummy(password, turn);
  if (!user || !ok) {
    if (right) await uncount(right);
    // Private (Vercel logs only) and without the identifier or password: tells a wrong
    // password apart from an account this server doesn't have.
    console.warn(`[login] failed: ${user ? "account found, password did not match" : "no account with that username/email"} (${identifier.includes("@") ? "email" : "username"} given)`);
    return Response.json({ error: "Incorrect username or password", field: "password" }, { status: 401 });
  }

  // Right, but from before the address was confirmed, and whoever has the mailbox hasn't said yet that it's theirs (lib/auth/codes.ts).
  if (user.pausedAt !== null) {
    await Promise.all([uncount(from), uncount(guesses)]);
    return Response.json({ error: "This password doesn't work yet. Sign in with a code by email, and we'll ask if it's yours. Or press “Forgot your password?”.", field: "password" }, { status: 403 });
  }
  // Reset or changed while this one was being checked: then it's the old one, and wrong.
  if (!(await createSession(user.id, user.passwordHash))) return Response.json({ error: "Incorrect username or password", field: "password" }, { status: 401 });
  // Neither counts a right one: that isn't guessing.
  await Promise.all([uncount(from), uncount(guesses)]);
  return Response.json({ user: await getSessionUser() });
});
