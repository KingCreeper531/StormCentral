import { keepOld, whatWaits } from "@/lib/auth/codes";
import { hashPassword } from "@/lib/auth/password";
import { setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser, whileSignedIn } from "@/lib/auth/session";
import { firstPasswordSchema, wrongField } from "@/lib/community-schemas";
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

/** The answer: nothing in it keeps them, a password takes their place. */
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
  const { password } = parsed.data;
  if (password === undefined) return (await keepOld(me.id)) ? Response.json({ ok: true }, { headers: NO_STORE }) : unauthorized();

  const over = Response.json({ error: "This was answered already. You can change your password in Settings.", over: true }, { status: 409, headers: NO_STORE });
  const waits = await whatWaits(me.id);
  if (!waits) return over;
  const passwordHash = await hashPassword(password);
  if (!(await setPassword(me.id, passwordHash, { paused: true, still: await whileSignedIn(me.id) }))) return over;
  await createSession(me.id, passwordHash);
  tellOwner(me.id, "password");
  return Response.json({ ok: true }, { headers: NO_STORE });
});
