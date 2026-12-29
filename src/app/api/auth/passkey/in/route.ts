import { askToSignIn, assertionSchema, keyOpens, openWith, passkeyConfig } from "@/lib/auth/passkeys";
import { waysIn } from "@/lib/auth/identities";
import { createSession, destroySession, getSessionUser } from "@/lib/auth/session";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";
import { FAILED_PER_IP, LOGIN_WINDOW_MS, PASSKEYS_ASKED_PER_IP } from "@/lib/server/sign-in-limits";
import { z } from "zod";

const NO_STORE = { "Cache-Control": "no-store" };
const no = (error: string, status: number, more: object = {}) => Response.json({ error, ...more }, { status, headers: NO_STORE });
/** `again`: somebody who is signed in shows that it's still them. */
const answerSchema = z.object({ response: assertionSchema, again: z.boolean().default(false) });

/** Without an answer: what the device is asked to sign. With one: signs in. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const config = passkeyConfig();
  if (!config) return no("Signing in this way isn't set up on this server.", 503);
  const ip = clientIp(req);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  if (!(body as { response?: unknown } | null)?.response) {
    const asked = await rateLimit(`passkey-ask:${ip}`, PASSKEYS_ASKED_PER_IP, LOGIN_WINDOW_MS);
    if (!asked.ok) return tooMany(asked.retryAfterSec);
    return Response.json({ options: await askToSignIn(config) }, { headers: NO_STORE });
  }
  const from = `login-ip:${ip}`;
  const tries = await rateLimit(from, FAILED_PER_IP, LOGIN_WINDOW_MS);
  if (!tries.ok) return tooMany(tries.retryAfterSec);
  const parsed = answerSchema.safeParse(body);
  if (!parsed.success) return no("Something went wrong. Try again.", 400);
  const opened = await openWith(config, parsed.data.response);
  if (opened === "late") return no("That took too long. Try again.", 410);
  if (opened === "unknown") return no("This doesn't open an account here any more. Sign in another way; you can add it again in Settings.", 404, { unknown: { rpId: config.rpID, credentialId: parsed.data.response.id } });
  if (opened === "no") return no("That didn't work. Sign in another way.", 401);
  if (parsed.data.again) {
    if ((await getSessionUser())?.id !== opened.userId) return no("That opens another account, not this one.", 409);
    await destroySession();
  }
  if (!(await createSession(opened.userId, keyOpens(opened.id))))
    return (await waysIn(opened.userId)).paused ? no("This doesn't work yet for your account. Sign in with a code by email, and we'll ask if the account is yours.", 403) : no("That didn't work. Sign in another way.", 401);
  await uncount(from);
  return Response.json({ user: await getSessionUser() }, { headers: NO_STORE });
}
