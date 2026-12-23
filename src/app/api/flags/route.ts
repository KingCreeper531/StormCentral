import { getSessionUser } from "@/lib/auth/session";
import { firstIssue, flagSchema } from "@/lib/community-schemas";
import { readJson } from "@/lib/server/body";
import { createFlag } from "@/lib/server/moderation-repo";
import { forbidden, sameOrigin, suspended, tooMany, unauthorized } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/rate-limit";
import { badRequest } from "@/lib/server/respond";

const noStore = { "Cache-Control": "private, no-store" };

/** Report a report, comment or account to the moderators. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  const rl = await rateLimit(`flag:${user.id}`, 20, 60 * 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = flagSchema.safeParse(json);
  if (!parsed.success) return badRequest(firstIssue(parsed.error));
  const r = await createFlag(user.id, parsed.data);
  if (!r.ok) return Response.json({ error: r.error }, { status: r.status, headers: noStore });
  return Response.json({ ok: true }, { status: 201, headers: noStore });
}
