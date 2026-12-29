import { z } from "zod";
import { googleConfig, startTrip } from "@/lib/auth/google";
import { leaveProvider, waysIn } from "@/lib/auth/identities";
import { notYou } from "@/lib/auth/its-you";
import { getSessionUser } from "@/lib/auth/session";
import { keepTrip } from "@/lib/auth/trip";
import { safeNext } from "@/lib/safe-next";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };
const startSchema = z.object({ next: z.string().max(1000).optional(), why: z.enum(["in", "join", "again"]).default("in"), password: z.string().max(200).optional() });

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
      const no = await notYou(me.id, password, "Your current password isn't right");
      if (no) return Response.json(no, { status: 400, headers: NO_STORE });
    }
  }
  const { trip, url } = startTrip(config, { next: safeNext(parsed.data.next), why, user });
  await keepTrip(trip);
  return Response.json({ url }, { headers: NO_STORE });
});

/** Google no longer opens this account. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const limit = await rateLimit(`google-leave:${me.id}`, 10, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  if (!(await leaveProvider("google", me.id)) && (await waysIn(me.id)).google)
    return Response.json({ error: "Google is the only way into this account. Set a password first." }, { status: 409, headers: NO_STORE });
  return Response.json({ ok: true }, { headers: NO_STORE });
}
