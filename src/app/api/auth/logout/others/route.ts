import { z } from "zod";
import { itsYou } from "@/lib/auth/its-you";
import { endOtherSessions, getSessionUser } from "@/lib/auth/session";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };
const schema = z.object({ password: z.string().max(200).optional() });

/** Signs the account out everywhere but here. Takes the password too: whoever finds it signed in mustn't put its owner out. */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const proof = await itsYou(me.id, schema.safeParse(body).data?.password, "Your current password isn't right");
  if ("no" in proof) return Response.json(proof.no, { status: 400, headers: NO_STORE });
  await endOtherSessions(me.id);
  return Response.json({ ok: true }, { headers: NO_STORE });
});
