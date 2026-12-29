import { eq } from "drizzle-orm";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { changePasswordSchema, firstIssue } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/rate-limit";

/** Change password while signed in. Other devices are signed out. */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = changePasswordSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: firstIssue(parsed.error) }, { status: 400 });

  const db = await getDb();
  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, me.id)).limit(1);
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return Response.json({ error: "Your current password isn't right" }, { status: 400 });
  }
  const passwordHash = await hashPassword(parsed.data.password);
  if (!(await setPassword(me.id, passwordHash, row.passwordHash)))
    return Response.json({ error: "The password was changed somewhere else in the meantime. Sign in with that one." }, { status: 409 });
  await createSession(me.id, passwordHash);
  return Response.json({ ok: true });
});
