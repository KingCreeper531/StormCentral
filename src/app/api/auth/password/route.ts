import { waysIn } from "@/lib/auth/identities";
import { itsYou } from "@/lib/auth/its-you";
import { hashPassword } from "@/lib/auth/password";
import { setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser, whileSignedIn } from "@/lib/auth/session";
import { changePasswordSchema, firstIssue, langOf } from "@/lib/community-schemas";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { rateLimit } from "@/lib/server/rate-limit";

/** Change password while signed in, or set the first one of an account without. Other devices are signed out. */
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

  if ((await waysIn(me.id)).paused) return Response.json({ error: "First say whether you chose your old password." }, { status: 409 });
  const proof = await itsYou(me.id, parsed.data.current, "Your current password isn't right");
  if ("no" in proof) return Response.json(proof.no, { status: 400 });
  const passwordHash = await hashPassword(parsed.data.password);
  // Signed out everywhere meanwhile, by a reset or a first code by email: then it isn't theirs to change any more.
  if (!(await setPassword(me.id, passwordHash, { instead: proof.hash, alone: parsed.data.alone, still: await whileSignedIn(me.id) })))
    return Response.json({ error: "The password was changed somewhere else in the meantime. Sign in with that one." }, { status: 409 });
  await createSession(me.id, passwordHash);
  tellOwner(me.id, parsed.data.alone ? "password alone" : "password", langOf(json));
  return Response.json({ ok: true });
});
