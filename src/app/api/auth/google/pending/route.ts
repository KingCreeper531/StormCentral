import { eq } from "drizzle-orm";
import { clearPending, whoIsPending } from "@/lib/auth/trip";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { forbidden, sameOrigin } from "@/lib/server/guard";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Who Google said is at this browser, and whether an account has that address already. Only they get to know: the address is confirmed as theirs. */
export async function GET() {
  const p = await whoIsPending();
  if (!p) return Response.json({ pending: null }, { headers: NO_STORE });
  const [user] = await (await getDb()).select({ id: users.id }).from(users).where(eq(users.email, p.email)).limit(1);
  return Response.json({ pending: { email: p.email, known: !!user, next: p.next } }, { headers: NO_STORE });
}

/** "Use a different Google account": forget this one. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  await clearPending();
  return Response.json({ ok: true }, { headers: NO_STORE });
}
