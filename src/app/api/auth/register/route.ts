import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import { createSession, isReservedUsername } from "@/lib/auth/session";
import { registerSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

const HOUR = 60 * 60_000;
/** From one address, which can be a whole school or a phone network's. */
const ACCOUNTS_PER_HOUR = 10;
const TRIES_PER_HOUR = 100;

const tryLater = (sec: number) => tooMany(sec, `Too many tries from this connection. Try again in ${Math.max(1, Math.ceil(sec / 60))} min.`);

export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const ip = clientIp(req);
  // Room for typing mistakes, but not for trying out which names and emails are taken.
  const tries = await rateLimit(`register-try:${ip}`, TRIES_PER_HOUR, HOUR);
  if (!tries.ok) return tryLater(tries.retryAfterSec);

  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400 });
  const { username, email, password, displayName } = parsed.data;
  if (isReservedUsername(username)) return Response.json({ error: "That username is reserved", field: "username" }, { status: 409 });

  const checked = await reviewProfile({ names: displayName ? [username, displayName] : [username] });
  if (checked.refused) return Response.json({ error: checked.refused, reason: checked.reason, field: "username" }, { status: 400 });

  const db = await getDb();
  const clash = await db
    .select({ username: users.username, email: users.email })
    .from(users)
    .where(or(eq(users.username, username), eq(users.email, email)))
    .limit(1);
  if (clash.length) {
    const field = clash[0]!.username.toLowerCase() === username.toLowerCase() ? "username" : "email";
    return Response.json({ error: `That ${field} is already registered`, field }, { status: 409 });
  }

  // Only what would make an account counts as one.
  const made = await rateLimit(`register:${ip}`, ACCOUNTS_PER_HOUR, HOUR);
  if (!made.ok) return tryLater(made.retryAfterSec);

  const id = randomUUID();
  try {
    await db.insert(users).values({
      id,
      username,
      email,
      passwordHash: await hashPassword(password, { tries: TRIES_PER_HOUR - tries.remaining }),
      displayName: displayName || username,
      avatarHue: Math.floor(Math.random() * 360),
      createdAt: Date.now(),
    });
  } catch (err) {
    // A unique-constraint race with a concurrent registration; anything else is a real failure.
    if (!/unique/i.test(`${err} ${(err as { cause?: unknown })?.cause}`)) throw err;
    return Response.json({ error: "That username or email is already registered" }, { status: 409 });
  }
  if (checked.holds.length) await replaceProfileHolds(id, checked.holds);
  await createSession(id);
  return Response.json({ user: { id, username, displayName: displayName || username } }, { status: 201 });
});
