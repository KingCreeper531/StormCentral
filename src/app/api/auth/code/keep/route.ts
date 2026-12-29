import { eq } from "drizzle-orm";
import { confirmed, keepOld, whatWaits } from "@/lib/auth/codes";
import { joinAccount } from "@/lib/auth/identities";
import { hashPassword } from "@/lib/auth/password";
import { setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser, whileSignedIn } from "@/lib/auth/session";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { firstPasswordSchema, langOf, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { rateLimit } from "@/lib/server/rate-limit";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Whether this account has ways in from before its address was confirmed that wait for an answer. */
export async function GET() {
  const me = await getSessionUser();
  return Response.json({ waits: me && (await whatWaits(me.id)) }, { headers: NO_STORE });
}

/** The answer: they stay, or a password takes their place. */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = firstPasswordSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400, headers: NO_STORE });
  if ("keep" in parsed.data) {
    if (!(await keepOld(me.id))) return unauthorized();
    await clearPending();
    return Response.json({ ok: true }, { headers: NO_STORE });
  }

  const { password } = parsed.data;
  const over = Response.json({ error: "This was answered already. You can change your password in Settings.", over: true }, { status: 409, headers: NO_STORE });
  const waits = await whatWaits(me.id);
  if (!waits) return over;
  const passwordHash = await hashPassword(password);
  if (!(await setPassword(me.id, passwordHash, { paused: true, still: await whileSignedIn(me.id) }))) return over;
  await createSession(me.id, passwordHash);
  // They came with Google, and the account had somebody else's: that's gone now.
  const person = await whoIsPending();
  const [own] = await (await getDb()).select({ email: users.email }).from(users).where(eq(users.id, me.id)).limit(1);
  const joined = !!person && person.email === own?.email.toLowerCase() && (await joinAccount(person.provider, person, me.id, confirmed));
  if (joined) await clearPending();
  tellOwner(me.id, joined ? "password and google" : "password", langOf(body));
  return Response.json({ ok: true }, { headers: NO_STORE });
});
