import { after } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { firstIssue } from "@/lib/community-schemas";
import { issueActionSchema } from "@/lib/issues";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, suspended, unauthorized } from "@/lib/server/guard";
import { actOnIssue, issueQueue, pruneIssues } from "@/lib/server/issues-repo";
import { tellModerators } from "@/lib/server/issues-mail";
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
  return Response.json(await issueQueue(), { headers: noStore });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const no = await moderator();
  if (no) return no;
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = issueActionSchema.safeParse(json);
  if (!parsed.success) return badRequest(firstIssue(parsed.error));
  const done = await actOnIssue(parsed.data);
  if (done === "newer") return Response.json({ error: "A new answer has come in the meantime. Read it first." }, { status: 409, headers: noStore });
  if (done === "gone") return Response.json({ error: "That no longer exists" }, { status: 404, headers: noStore });
  // One brought back, or one that turned out to be about a hole, has to be known soon.
  if (parsed.data.action === "restore" || parsed.data.action === "private") after(() => tellModerators().then(() => {}, (err: unknown) => console.error("[issues] nobody told by mail:", err instanceof Error ? err.name : "error")));
  return Response.json({ ok: true }, { headers: noStore });
}
