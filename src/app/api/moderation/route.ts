import { getSessionUser } from "@/lib/auth/session";
import type { ModerationDto } from "@/lib/community";
import { firstIssue, moderationActionSchema } from "@/lib/community-schemas";
import { readJson } from "@/lib/server/body";
import { findUserId, keepContent, moderationQueue, removeContent, suspendedAccounts, suspendUser, unsuspendUser } from "@/lib/server/moderation-repo";
import { forbidden, sameOrigin, suspended, unauthorized } from "@/lib/server/guard";
import { badRequest } from "@/lib/server/respond";

const noStore = { "Cache-Control": "private, no-store" };
const notFound = () => Response.json({ error: "That no longer exists" }, { status: 404, headers: noStore });

/** The moderation queue: everything with open flags, and the accounts suspended now. Moderators only, and not while suspended. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  if (!user.moderator) return forbidden("Moderators only");
  const [queue, accounts] = await Promise.all([moderationQueue(), suspendedAccounts()]);
  return Response.json({ ...queue, suspended: accounts } satisfies ModerationDto, { headers: noStore });
}

/** Act on the queue: keep, remove, suspend or unsuspend (a suspended moderator can't lift their own). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  if (!user.moderator) return forbidden("Moderators only");
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = moderationActionSchema.safeParse(json);
  if (!parsed.success) return badRequest(firstIssue(parsed.error));
  const a = parsed.data;

  if (a.action === "keep") await keepContent(a.type, a.id);
  else if (a.action === "remove") {
    if (!(await removeContent(a.type, a.id))) return notFound();
  } else {
    const id = await findUserId(a.username);
    if (!id) return notFound();
    if (a.action === "suspend") {
      if (id === user.id) return badRequest("You can't suspend yourself");
      return Response.json({ ok: true, suspendedUntil: await suspendUser(id, a.days) }, { headers: noStore });
    }
    await unsuspendUser(id);
  }
  return Response.json({ ok: true }, { headers: noStore });
}
