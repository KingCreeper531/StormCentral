import { after } from "next/server";
import { firstIssue } from "@/lib/community-schemas";
import { mineSchema } from "@/lib/issues";
import { readJson } from "@/lib/server/body";
import { tellModerators } from "@/lib/server/issues-mail";
import { answerMine, deleteMine, readMine } from "@/lib/server/issues-repo";
import { clientHome, clientIp, rateLimit } from "@/lib/server/rate-limit";
import { answer, fromWebsite, readable, websiteOptions } from "@/lib/server/website-door";

export const OPTIONS = websiteOptions;

/**
 * POST /api/issues/mine: a writer's own report, by the secret of their link: read it, answer, or delete all of it. The secret comes
 * in the body, never in an address, so it's in no log.
 */
export async function POST(req: Request) {
  if (!fromWebsite(req)) return answer({ error: "Forbidden" }, 403);
  const rl = await rateLimit(`issue-mine:${clientIp(req)}`, 60, 10 * 60_000);
  if (!rl.ok) return answer({ error: "Too many tries from this connection. Try again later." }, 429, { "Retry-After": String(rl.retryAfterSec) });
  const json = await readJson(req);
  if (json instanceof Response) return readable(json);
  const parsed = mineSchema.safeParse(json);
  if (!parsed.success) return answer({ error: firstIssue(parsed.error) }, 400);
  const a = parsed.data;
  const gone = () => answer({ error: "There's no such report. It may have been deleted." }, 404);
  if (a.action === "delete") return (await deleteMine(a.id, a.key)) ? answer({ ok: true }) : gone();
  let danger = false;
  if (a.action === "answer") {
    const few = await rateLimit(`issue-answer:${clientHome(req)}`, 20, 24 * 3_600_000);
    if (!few.ok) return answer({ error: "That's as many answers as we take in a day from here." }, 429, { "Retry-After": String(few.retryAfterSec) });
    const done = await answerMine(a.id, a.key, a.body);
    if (done === "gone") return gone();
    if (done === "refused") return answer({ error: "This report was refused, so nobody reads more about it. You can delete it." }, 409);
    if (done === "full") return answer({ error: "This report has as many answers as it can hold. Write a new one." }, 400);
    danger = done.danger;
    // About a warning or a security problem it may be urgent; of the rest the mail says nothing.
    after(() => tellModerators().catch((err: unknown) => console.error("[issues] nobody told by mail:", err instanceof Error ? err.name : "error")));
  }
  const mine = await readMine(a.id, a.key);
  return mine ? answer({ ...mine, danger: danger || undefined }) : gone();
}
