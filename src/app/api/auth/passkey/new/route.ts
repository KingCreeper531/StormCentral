import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { isClash } from "@/lib/auth/identities";
import { askForKey, createWithKey, deviceName, keyOpens, newKeySchema, passkeyConfig, readKey } from "@/lib/auth/passkeys";
import { createSession, getSessionUser, isReservedUsername } from "@/lib/auth/session";
import { passkeyAccountSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin } from "@/lib/server/guard";
import { clientIp } from "@/lib/server/rate-limit";
import { accountMade, registerTry } from "@/lib/server/sign-in-limits";

const no = (error: string, status: number, more: object = {}) => Response.json({ error, ...more }, { status, headers: { "Cache-Control": "no-store" } });

/** A new account without a password. First with a name and an address, for what the device is asked to sign; then with its key too. Same rules as register, both times. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const config = passkeyConfig();
  if (!config) return no("Signing in this way isn't set up on this server.", 503);
  const ip = clientIp(req);
  const tries = await registerTry(ip);
  if (tries instanceof Response) return tries;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = passkeyAccountSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400, headers: { "Cache-Control": "no-store" } });
  const { username, email } = parsed.data;
  if (isReservedUsername(username)) return no("That username is reserved", 409, { field: "username" });
  const checked = await reviewProfile({ names: [username] });
  if (checked.refused) return no(checked.refused, 400, { reason: checked.reason, field: "username" });
  const clash = await (await getDb())
    .select({ username: users.username })
    .from(users)
    .where(or(eq(users.username, username), eq(users.email, email)));
  if (clash.length) {
    const field = clash.some((c) => c.username.toLowerCase() === username.toLowerCase()) ? "username" : "email";
    return no(`That ${field} is already registered`, 409, { field });
  }

  const answer = (body as { response?: unknown }).response;
  if (!answer) return Response.json({ options: await askForKey(config, "new", { id: randomUUID(), username }) }, { headers: { "Cache-Control": "no-store" } });
  const response = newKeySchema.safeParse(answer);
  if (!response.success) return no("Something went wrong. Try again.", 400);
  const key = await readKey(config, "new", response.data);
  if (!key) return no("That took too long. Try again.", 410);
  const full = await accountMade(ip);
  if (full) return full;
  try {
    await createWithKey(key, deviceName(req.headers.get("user-agent")), { username, email, avatarHue: Math.floor(Math.random() * 360) });
  } catch (err) {
    if (!isClash(err)) throw err;
    return no("That username or email is already registered", 409);
  }
  if (checked.holds.length) await replaceProfileHolds(key.userId, checked.holds);
  await createSession(key.userId, keyOpens(key.id));
  return Response.json({ user: await getSessionUser() }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
