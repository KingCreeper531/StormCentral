import { after } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { firstIssue } from "@/lib/community-schemas";
import { issueActionSchema } from "@/lib/issues";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, suspended, unauthorized } from "@/lib/server/guard";
import { actOnIssue, issueQueue, pruneIssues } from "@/lib/server/issues-repo";
import { badRequest } from "@/lib/server/respond";

const noStore = { "Cache-Control": "private, no-store" };

async function moderator(): Promise<Response | null> {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  return suspended(user) ?? (user.moderator ? null : forbidden("Moderators only"));
}

/** What people reported about Storm Central itself (lib/issues), for the moderation page. */
export async function GET() {
  const no = await moderator();
  if (no) return no;
  after(() => pruneIssues().catch(() => {}));
  return Response.json({ issues: await issueQueue() }, { headers: noStore });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const no = await moderator();
  if (no) return no;
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = issueActionSchema.safeParse(json);
  if (!parsed.success) return badRequest(firstIssue(parsed.error));
  if (!(await actOnIssue(parsed.data))) return Response.json({ error: "That no longer exists" }, { status: 404, headers: noStore });
  return Response.json({ ok: true }, { headers: noStore });
}
