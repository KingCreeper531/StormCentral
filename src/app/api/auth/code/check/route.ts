import { eq } from "drizzle-orm";
import { checkCode, confirmed, whatWaits } from "@/lib/auth/codes";
import { joinAccount } from "@/lib/auth/identities";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { langOf } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { tellOwner } from "@/lib/server/owner-mail";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";
import { FAILED_PER_IP, LOGIN_WINDOW_MS } from "@/lib/server/sign-in-limits";

const no = (error: string, status: number) => Response.json({ error, field: "code" }, { status, headers: { "Cache-Control": "no-store" } });

/** Signs in with the six digits from the mail. `waits`: the account has older ways in, and the page asks about them next. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  // The same counter as wrong passwords.
  const from = `login-ip:${clientIp(req)}`;
  const ip = await rateLimit(from, FAILED_PER_IP, LOGIN_WINDOW_MS);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  // As it was pasted, with a space in the middle or a line's end.
  const code = String((body as { code?: unknown } | null)?.code ?? "").slice(0, 100).replace(/\D/g, "");
  if (code.length !== 6) return no("Enter the six digits from the email", 400);
  const checked = await checkCode(code);
  if (checked === "wrong") return no("That isn't the code. Use the one from the newest email.", 401);
  if (checked === "over") return no("That code doesn't work any more. Press “Send a new code”.", 410);
  const { userId } = checked;

  const [user] = await (await getDb()).select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  // Gone in the meantime.
  if (!user || !(await createSession(userId, confirmed))) return no("That code doesn't work any more. Press “Send a new code”.", 410);
  await uncount(from);
  // On the way in with Google when the account turned out to exist: now our mail says too that the address is theirs.
  const person = await whoIsPending();
  const mine = person?.email === user.email.toLowerCase();
  const joined = mine && (await joinAccount(person.provider, person, userId, confirmed));
  if (joined) tellOwner(userId, "google", langOf(body));
  const waits = (await whatWaits(userId)) !== null;
  // Another Google account is in its place, but waits: theirs may follow with the answer (../keep).
  if (joined || (mine && !waits)) await clearPending();
  return Response.json({ user: await getSessionUser(), ...(mine && { next: person.next }), ...(joined && { joined }), waits }, { headers: { "Cache-Control": "no-store" } });
}
