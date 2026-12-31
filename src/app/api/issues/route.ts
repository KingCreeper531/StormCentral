import { after } from "next/server";
import { MAX_IMAGE_BYTES } from "@/lib/community-more";
import { firstIssue } from "@/lib/community-schemas";
import { MAX_PICTURES, newIssueSchema, type IssuesDto } from "@/lib/issues";
import { readForm } from "@/lib/server/body";
import { redraw } from "@/lib/server/issue-picture";
import { createIssue, publicList, pruneIssues, roomFor, roomForPictures, sentBefore, type Picture } from "@/lib/server/issues-repo";
import { mailModerators } from "@/lib/server/issues-mail";
import { clientHome, rateLimit } from "@/lib/server/rate-limit";
import { isPerson, reportsState, turnstile } from "@/lib/server/turnstile";
import { answer, forWebsite, fromWebsite, readable, websiteOptions } from "@/lib/server/website-door";

export const OPTIONS = websiteOptions;

const HOUR = 3_600_000;
const MAX_BYTES = MAX_PICTURES * MAX_IMAGE_BYTES + 64 * 1024;

/** GET /api/issues: what everybody may read, and whether a report can be sent. The website's Reports page asks it. */
export async function GET() {
  const keys = turnstile();
  const open = reportsState() === "open";
  const list: IssuesDto = { open, siteKey: open ? keys!.siteKey : null, issues: keys ? await publicList() : [] };
  return Response.json(list, { headers: { ...forWebsite, "Cache-Control": "public, max-age=30, s-maxage=60" } });
}

/**
 * POST /api/issues (multipart/form-data): a report, from anybody. It waits, hidden, until a moderator has read it. The page made
 * the secret key itself, so sending the same report again after a lost answer gives the same id and no second report.
 */
export async function POST(req: Request) {
  if (!fromWebsite(req)) return answer({ error: "Forbidden" }, 403);
  if (reportsState() !== "open") return answer({ error: "Reports can't be sent here right now. Write us a mail instead." }, 503);
  const home = clientHome(req);
  // Before anything is read: every try counts, also those that are refused later.
  const tries = await rateLimit(`issue-try:${home}`, 20, HOUR);
  if (!tries.ok) return answer({ error: "Too many tries from this connection. Try again later." }, 429, { "Retry-After": String(tries.retryAfterSec) });

  const form = await readForm(req, MAX_BYTES, "The pictures are too large");
  if (form instanceof Response) return readable(form);
  if (!form) return answer({ error: "The report couldn't be read" }, 400);
  const parsed = newIssueSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return answer({ error: firstIssue(parsed.error) }, 400);
  const v = parsed.data;

  const files = form.getAll("picture").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_PICTURES) return answer({ error: `At most ${MAX_PICTURES} pictures` }, 400);
  if (files.some((f) => f.size > MAX_IMAGE_BYTES)) return answer({ error: "A picture is too large (max 2.5 MB)" }, 400);

  const person = await isPerson(v.turnstile);
  if (person === "away") return answer({ error: "The check that you're a person doesn't answer. Try again in a moment.", again: true }, 503);
  if (person === "no") return answer({ error: "The check that you're a person has run out. Press Send again.", again: true }, 400);

  const before = await sentBefore(v.key);
  if (before) return answer({ id: before }, 200);
  for (const [key, most, window] of [[`issue-home:${home}`, 5, 24 * HOUR], ["issue-all:", 300, 24 * HOUR]] as const) {
    // A wrong warning is heard also on a day when many write: it only has the limit of its own connection.
    if (key === "issue-all:" && v.kind === "warning") continue;
    const rl = await rateLimit(key, most, window);
    if (!rl.ok) return answer({ error: "That's as many reports as we take in a day from here. Write us a mail instead." }, 429, { "Retry-After": String(rl.retryAfterSec) });
  }
  if (!(await roomFor(v.kind))) return answer({ error: "So many reports are waiting that we can't take more right now. Write us a mail instead." }, 503);

  // Last, and only for a person within the limits: drawing a picture anew is work.
  const pictures: Picture[] = [];
  if (files.length) {
    if (!(await roomForPictures())) return answer({ error: "We can't take pictures right now. Take them out and send your text." }, 503);
    for (const f of files) {
      const p = await redraw(new Uint8Array(await f.arrayBuffer()));
      if (!p) return answer({ error: "A picture couldn't be read. JPEG, PNG and WebP work." }, 400);
      pictures.push(p);
    }
  }

  const { id, danger, made } = await createIssue(v, pictures);
  if (made)
    after(async () => {
      if (v.kind === "warning" || v.kind === "security") await mailModerators(v).catch((err: unknown) => console.error("[issues] nobody told by mail:", err instanceof Error ? err.name : "error"));
      await pruneIssues().catch(() => {});
    });
  return answer({ id, danger: danger || undefined }, 201);
}
