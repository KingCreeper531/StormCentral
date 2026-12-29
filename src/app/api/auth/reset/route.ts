import { hashPassword } from "@/lib/auth/password";
import { consumeResetToken, setPassword } from "@/lib/auth/reset";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { resetSchema, wrongField } from "@/lib/community-schemas";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

/** Sets a new password from a reset link, signs out other devices and signs in here. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const ip = await rateLimit(`reset-ip:${clientIp(req)}`, 20, 15 * 60_000);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400 });

  const userId = await consumeResetToken(parsed.data.token);
  if (!userId) return Response.json({ error: "This reset link has expired or was already used. Ask for a new one." }, { status: 400 });

  const passwordHash = await hashPassword(parsed.data.password, { mustRun: true });
  await setPassword(userId, passwordHash);
  await createSession(userId, passwordHash);
  return Response.json({ user: await getSessionUser() });
}
