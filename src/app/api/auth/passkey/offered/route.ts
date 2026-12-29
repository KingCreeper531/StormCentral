import { mayOffer, passkeysHere, wasOffered } from "@/lib/auth/passkeys";
import { getSessionUser } from "@/lib/auth/session";
import { forbidden, sameOrigin, unauthorized } from "@/lib/server/guard";

/** Whether to offer signing in with a face, finger or PIN, which happens once: asking is that once, whatever the answer. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  if (!(await passkeysHere())) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const me = await getSessionUser();
  if (!me) return unauthorized();
  const offer = await mayOffer(me.id);
  if (offer) await wasOffered(me.id);
  return Response.json({ offer }, { headers: { "Cache-Control": "no-store" } });
}
