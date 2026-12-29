import { eq } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import { joinAccount, waysIn } from "@/lib/auth/identities";
import { consumeResetToken, setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { resetSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

/** Sets a new password from a reset link, signs out other devices and signs in here. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const ip = await rateLimit(`reset-ip:${clientIp(req)}`, 20, 15 * 60_000);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400 });

  const userId = await consumeResetToken(parsed.data.token);
  if (!userId) return Response.json({ error: "This reset link has expired or was already used. Ask for a new one." }, { status: 400 });

  const db = await getDb();
  const passwordHash = await hashPassword(parsed.data.password, { mustRun: true });
  const had = await waysIn(userId);
  // Whoever else had got in is out, whatever way: nobody ever confirmed our addresses, and a provider's may have been given to somebody new.
  await setPassword(userId, passwordHash);
  const [found] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!found) return Response.json({ error: "This reset link has expired or was already used. Ask for a new one." }, { status: 400 });
  // On the way in with Google when the account turned out to exist: now both our mail and Google say the address is theirs.
  const person = await whoIsPending();
  const joined = person?.email === found.email.toLowerCase() && (await joinAccount(person.provider, person, userId, { passwordHash }));
  if (joined) await clearPending();
  await createSession(userId, passwordHash);
  tellOwner(userId, joined ? "password and google" : "password");
  // `left`: what else opened this account until now, and the page says that it doesn't any more.
  return Response.json({ user: await getSessionUser(), ...(joined ? { next: person.next } : had.passkeys.length ? { left: "all" } : had.google && { left: "google" }) });
}
