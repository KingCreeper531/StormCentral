import { eq } from "drizzle-orm";
import { joinAccount, NO_PASSWORD } from "@/lib/auth/identities";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { firstIssue, joinSchema } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";
import { FAILED_PER_ACCOUNT, FAILED_PER_IP, LOGIN_WINDOW_MS } from "@/lib/server/sign-in-limits";

const no = (error: string, status: number, field?: string) => Response.json({ error, field }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * An account here has the address Google confirmed. Nobody ever confirmed it here, so whoever made that account may be
 * somebody else: it takes its password once before Google opens it. (Or a new one by our mail: api/auth/reset.)
 */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  // The same counters as signing in: this mustn't be a second place to guess at.
  const from = `login-ip:${clientIp(req)}`;
  const ip = await rateLimit(from, FAILED_PER_IP, LOGIN_WINDOW_MS);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) return no(firstIssue(parsed.error), 400, "password");
  const person = await whoIsPending();
  if (!person) return no("That took too long. Start again with Google.", 410);
  const acct = await rateLimit(`login-acct:${person.email}`, FAILED_PER_ACCOUNT, LOGIN_WINDOW_MS);
  if (!acct.ok) return tooMany(acct.retryAfterSec);

  const [user] = await (await getDb())
    .select({ id: users.id, username: users.username, displayName: users.displayName, hash: users.passwordHash })
    .from(users)
    .where(eq(users.email, person.email))
    .limit(1);
  const turn = { tries: FAILED_PER_IP - ip.remaining };
  const ok = user && user.hash !== NO_PASSWORD ? await verifyPassword(parsed.data.password, user.hash, turn) : await verifyAgainstDummy(parsed.data.password, turn);
  if (!user || !ok) return no("That password isn't right", 401, "password");
  if (!(await joinAccount(person.provider, person, user.id, { passwordHash: user.hash }))) return no("Another Google account opens this account already. Use that one, or sign in with your password.", 409);
  if (!(await createSession(user.id, user.hash))) return no("That password isn't right", 401, "password");
  await uncount(from);
  await clearPending();
  tellOwner(user.id, "google");
  return Response.json({ user: { id: user.id, username: user.username, displayName: user.displayName }, next: person.next });
});
