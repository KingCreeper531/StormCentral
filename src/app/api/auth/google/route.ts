import { z } from "zod";
import { startAppTrip } from "@/lib/auth/app-trip";
import { googleConfig, startTrip } from "@/lib/auth/google";
import { leaveProvider, waysIn } from "@/lib/auth/identities";
import { itsYou } from "@/lib/auth/its-you";
import { endOtherSessions, getSessionUser } from "@/lib/auth/session";
import { passkeyMode } from "@/lib/auth/passkeys";
import { keepTrip } from "@/lib/auth/trip";
import { langOf } from "@/lib/community-schemas";
import { safeNext } from "@/lib/safe-next";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };
const startSchema = z.object({ next: z.string().max(1000).optional(), why: z.enum(["in", "join", "again"]).default("in"), app: z.boolean().optional(), password: z.string().max(200).optional() });

/** Where to send the browser to sign in with Google. A page asks for it and goes there itself: a form may only lead to our own pages. */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const config = googleConfig();
  if (!config) return Response.json({ error: "Signing in with Google isn't set up on this server." }, { status: 503, headers: NO_STORE });
  // Google brings people back to one address: somebody on another one would come back without the cookie that knows them.
  if (new URL(req.headers.get("origin")!).origin !== config.site)
    return Response.json({ error: "Signing in with Google doesn't work at this address." }, { status: 409, headers: NO_STORE });
  const ip = await rateLimit(`google-start:${clientIp(req)}`, 60, 15 * 60_000);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = startSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Something went wrong. Try again." }, { status: 400, headers: NO_STORE });
  const { why, password } = parsed.data;
  let user: string | undefined;
  if (why !== "in") {
    const me = await getSessionUser();
    if (!me) return unauthorized();
    user = me.id;
    if (why === "join") {
      const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
      if (!limit.ok) return tooMany(limit.retryAfterSec);
      const proof = await itsYou(me.id, password, "Your current password isn't right");
      if ("no" in proof) return Response.json(proof.no, { status: 400, headers: NO_STORE });
    }
  }
  const { trip, url } = startTrip(config, { next: safeNext(parsed.data.next), why, user, lang: langOf(body) }, parsed.data.app && why === "in" ? startAppTrip(config) : undefined);
  await keepTrip(config, trip);
  return Response.json({ url }, { headers: NO_STORE });
});

const leaveSchema = z.object({ password: z.string().max(200).optional() });

/** Google no longer opens this account. Takes the password too. */
export const DELETE = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`password:${me.id}`, 8, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const only = Response.json({ error: "Google is the only way into this account. Set a password first." }, { status: 409, headers: NO_STORE });
  const ways = await waysIn(me.id);
  if (ways.google && !ways.password && (passkeyMode() !== "on" || !ways.passkeys.length)) return only;
  const proof = await itsYou(me.id, leaveSchema.safeParse(body).data?.password, "Your current password isn't right");
  if ("no" in proof) return Response.json(proof.no, { status: 400, headers: NO_STORE });
  if (await leaveProvider("google", me.id)) {
    await endOtherSessions(me.id);
    tellOwner(me.id, "no google", langOf(body));
  } else if ((await waysIn(me.id)).google) return only;
  return Response.json({ ok: true }, { headers: NO_STORE });
});
