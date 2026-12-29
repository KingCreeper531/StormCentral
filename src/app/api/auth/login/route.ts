import { eq, or } from "drizzle-orm";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { loginSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";

/** Wrong tries from one address. A school or a phone network can be thousands of people behind one, so signing in isn't counted. */
const FAILED_PER_IP = 40;
/** And for one account, from anywhere. */
const FAILED_PER_ACCOUNT = 8;

export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  // Throttle per IP and per account to blunt both spraying and stuffing. The IP
  // comes first, before the body is read, and a refused IP never reaches the
  // account counters (so can't flood them with made-up names).
  const from = `login-ip:${clientIp(req)}`;
  const ip = await rateLimit(from, FAILED_PER_IP, 15 * 60_000);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400 });
  const { identifier, password } = parsed.data;
  const guesses = `login-acct:${identifier.toLowerCase()}`;
  const acct = await rateLimit(guesses, FAILED_PER_ACCOUNT, 15 * 60_000);
  if (!acct.ok) return tooMany(acct.retryAfterSec);

  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, username: users.username, displayName: users.displayName, passwordHash: users.passwordHash })
    .from(users)
    .where(or(eq(users.username, identifier), eq(users.email, identifier.toLowerCase())))
    .limit(1);

  const turn = { tries: FAILED_PER_IP - ip.remaining };
  const ok = user ? await verifyPassword(password, user.passwordHash, turn) : await verifyAgainstDummy(password, turn);
  if (!user || !ok) {
    // Private (Vercel logs only) and without the identifier or password: tells a wrong
    // password apart from an account this server doesn't have.
    console.warn(`[login] failed: ${user ? "account found, password did not match" : "no account with that username/email"} (${identifier.includes("@") ? "email" : "username"} given)`);
    return Response.json({ error: "Incorrect username or password", field: "password" }, { status: 401 });
  }

  // Neither counts a right one: signing in on several devices, or again and again, isn't guessing.
  await Promise.all([uncount(from), uncount(guesses)]);
  await createSession(user.id);
  return Response.json({ user: await getSessionUser() });
});
