import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import { createSession, isReservedUsername } from "@/lib/auth/session";
import { registerSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, unlessBusy } from "@/lib/server/guard";
import { clientIp } from "@/lib/server/rate-limit";
import { accountMade, registerTry } from "@/lib/server/sign-in-limits";

export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const ip = clientIp(req);
  const tries = await registerTry(ip);
  if (tries instanceof Response) return tries;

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

  const full = await accountMade(ip);
  if (full) return full;

  const id = randomUUID();
  try {
    await db.insert(users).values({
      id,
      username,
      email,
      passwordHash: await hashPassword(password, { tries }),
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
