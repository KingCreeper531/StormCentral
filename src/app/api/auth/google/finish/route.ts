import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { createAccount, isClash } from "@/lib/auth/identities";
import { createSession, isReservedUsername } from "@/lib/auth/session";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { chooseNameSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin } from "@/lib/server/guard";
import { clientIp } from "@/lib/server/rate-limit";
import { accountMade, registerTry } from "@/lib/server/sign-in-limits";

const no = (error: string, status: number, more: object = {}) => Response.json({ error, ...more }, { status, headers: { "Cache-Control": "no-store" } });

/** The first time with Google: they choose their username themselves, and get an account that has no password. Same rules as register. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const ip = clientIp(req);
  const tries = await registerTry(ip);
  if (tries instanceof Response) return tries;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = chooseNameSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400, headers: { "Cache-Control": "no-store" } });
  const { username } = parsed.data;
  const person = await whoIsPending();
  if (!person) return no("That took too long. Start again with Google.", 410);
  if (isReservedUsername(username)) return no("That username is reserved", 409, { field: "username" });
  const checked = await reviewProfile({ names: [username] });
  if (checked.refused) return no(checked.refused, 400, { reason: checked.reason, field: "username" });

  const clash = await (await getDb())
    .select({ email: users.email })
    .from(users)
    .where(or(eq(users.username, username), eq(users.email, person.email)));
  if (clash.some((c) => c.email.toLowerCase() === person.email)) return no("That email is already registered", 409, { known: true });
  if (clash.length) return no("That username is already registered", 409, { field: "username" });

  const full = await accountMade(ip);
  if (full) return full;
  const id = randomUUID();
  try {
    await createAccount(person.provider, person, { id, username, displayName: username, avatarHue: Math.floor(Math.random() * 360) });
  } catch (err) {
    if (!isClash(err)) throw err;
    return no("That username or email is already registered", 409);
  }
  if (checked.holds.length) await replaceProfileHolds(id, checked.holds);
  await clearPending();
  await createSession(id);
  return Response.json({ user: { id, username, displayName: username }, next: person.next }, { status: 201 });
}
