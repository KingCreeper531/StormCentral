import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, getSessionUser, isReservedUsername } from "@/lib/auth/session";
import { registerSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";

const HOUR = 60 * 60_000;
/** From one address, which can be a whole school or a phone network's. */
const ACCOUNTS_PER_HOUR = 10;
const TRIES_PER_HOUR = 100;

const tryLater = (sec: number) => tooMany(sec, `Too many tries from this connection. Try again in ${Math.max(1, Math.ceil(sec / 60))} min.`);

/** The line broke after the account was made, and the page sends the same again. */
const AGAIN_MS = 10 * 60_000;

/**
 * Whether this is the same person sending the same once more: then they're signed in to the account they have, instead of
 * hearing that somebody has their name. Counted with the guesses at a password, and only for an account just made, so
 * that this is no other place to guess at.
 */
async function justMade(found: Awaited<ReturnType<typeof withEither>>, username: string, email: string, password: string, tries: number): Promise<boolean> {
  const [account] = found;
  if (found.length !== 1 || !account || account.username.toLowerCase() !== username.toLowerCase() || account.email.toLowerCase() !== email || Date.now() - account.createdAt > AGAIN_MS) return false;
  const guesses = `login-acct:${email}`;
  if (!(await rateLimit(guesses, 8, 15 * 60_000)).ok || !(await verifyPassword(password, account.passwordHash, { tries }))) return false;
  await uncount(guesses);
  // Not when it was reset while this was being checked.
  return createSession(account.id, account.passwordHash);
}

/** Who has the name or the address already. */
const withEither = async (username: string, email: string) =>
  (await getDb())
    .select({ id: users.id, username: users.username, email: users.email, passwordHash: users.passwordHash, createdAt: users.createdAt })
    .from(users)
    .where(or(eq(users.username, username), eq(users.email, email)));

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

  const turn = TRIES_PER_HOUR - tries.remaining;
  const clash = await withEither(username, email);
  if (clash.length) {
    if (await justMade(clash, username, email, password, turn)) return Response.json({ user: await getSessionUser() }, { status: 201 });
    const field = clash[0]!.username.toLowerCase() === username.toLowerCase() ? "username" : "email";
    return Response.json({ error: `That ${field} is already registered`, field }, { status: 409 });
  }

  // Only what would make an account counts as one.
  const made = await rateLimit(`register:${ip}`, ACCOUNTS_PER_HOUR, HOUR);
  if (!made.ok) return tryLater(made.retryAfterSec);

  const id = randomUUID();
  try {
    await (await getDb()).insert(users).values({
      id,
      username,
      email,
      passwordHash: await hashPassword(password, { tries: turn }),
      displayName: displayName || username,
      avatarHue: Math.floor(Math.random() * 360),
      createdAt: Date.now(),
    });
  } catch (err) {
    // A unique-constraint race with a concurrent registration; anything else is a real failure.
    if (!/unique/i.test(`${err} ${(err as { cause?: unknown })?.cause}`)) throw err;
    // Or the same once more, while the first was still in the line.
    if (await justMade(await withEither(username, email), username, email, password, turn)) return Response.json({ user: await getSessionUser() }, { status: 201 });
    return Response.json({ error: "That username or email is already registered" }, { status: 409 });
  }
  if (checked.holds.length) await replaceProfileHolds(id, checked.holds);
  await createSession(id);
  return Response.json({ user: await getSessionUser() }, { status: 201 });
});
