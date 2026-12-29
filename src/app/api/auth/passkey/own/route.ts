import { z } from "zod";
import { waysIn, isClash } from "@/lib/auth/identities";
import { itsYou } from "@/lib/auth/its-you";
import { addKey, askForKey, deviceName, newKeySchema, passkeysHere, PASSKEYS_PER_ACCOUNT, readKey, removeKey } from "@/lib/auth/passkeys";
import { endOtherSessions, getSessionUser, whileSignedIn } from "@/lib/auth/session";
import { langOf } from "@/lib/community-schemas";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { rateLimit } from "@/lib/server/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };
const no = (error: string, status: number, more: object = {}) => Response.json({ error, ...more }, { status, headers: NO_STORE });
const WRONG = "Your current password isn't right";
const askSchema = z.object({ password: z.string().max(200).optional() });
const removeSchema = askSchema.extend({ id: z.string().min(1).max(1400) });

/**
 * One more device for whoever is signed in. First what it's asked to sign, for which they show that it's them: with their
 * password, or by having signed in just now in this very session, as it's offered right after that. Then its key.
 */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const config = await passkeysHere();
  if (!config) return no("Not found", 404);
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const body = await readJson(req);
  if (body instanceof Response) return body;

  const answer = (body as { response?: unknown } | null)?.response;
  if (answer) {
    const parsed = newKeySchema.safeParse(answer);
    if (!parsed.success) return no("Something went wrong. Try again.", 400);
    const key = await readKey(config, "own", parsed.data);
    if (!key || key.userId !== me.id) return no("That took too long. Try again.", 410);
    const name = deviceName(req.headers.get("user-agent"));
    try {
      // Signed out meanwhile, by a reset or a first code by email: then it isn't theirs to add any more.
      if (!(await addKey(key, name, await whileSignedIn(me.id)))) return no("That didn't work. Try again.", 409);
    } catch (err) {
      if (!isClash(err)) throw err;
      return no("This device opens an account already.", 409);
    }
    tellOwner(me.id, "passkey", langOf(body), name);
    return Response.json({ ok: true }, { headers: NO_STORE });
  }

  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const ways = await waysIn(me.id);
  if (ways.paused) return no("First answer whether this account is yours: sign in with a code by email.", 409);
  if (ways.passkeys.length >= PASSKEYS_PER_ACCOUNT) return no("You have 10 devices here already, which is the most. Remove one first.", 409);
  const proof = await itsYou(me.id, askSchema.safeParse(body).data?.password, WRONG, { orJustNow: true });
  if ("no" in proof) return no(proof.no.error, 400, { again: proof.no.again });
  return Response.json({ options: await askForKey(config, "own", me) }, { headers: NO_STORE });
});

/** A device no longer opens this account. That can always be done, whether or not this server lets anybody add one (passkeyMode). Takes the password too. */
export const DELETE = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = removeSchema.safeParse(body);
  if (!parsed.success) return no("Something went wrong. Try again.", 400);
  const proof = await itsYou(me.id, parsed.data.password, WRONG);
  if ("no" in proof) return no(proof.no.error, 400, { again: proof.no.again });
  const name = (await waysIn(me.id)).passkeys.find((k) => k.id === parsed.data.id)?.name;
  if (await removeKey(me.id, parsed.data.id)) {
    // And signs it out, wherever it is.
    await endOtherSessions(me.id);
    tellOwner(me.id, "no passkey", langOf(body), name);
  } else if ((await waysIn(me.id)).passkeys.some((k) => k.id === parsed.data.id)) return no("This is the only way into your account. Set a password first.", 409);
  return Response.json({ ok: true }, { headers: NO_STORE });
});
