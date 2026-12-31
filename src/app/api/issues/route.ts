import { after } from "next/server";
import { MAX_IMAGE_BYTES } from "@/lib/community-more";
import { firstIssue } from "@/lib/community-schemas";
import { MAX_PICTURES, newIssueSchema, type IssuesDto } from "@/lib/issues";
import { readForm } from "@/lib/server/body";
import { redraw } from "@/lib/server/issue-picture";
import { tellModerators } from "@/lib/server/issues-mail";
import { createIssue, publicList, pruneIssues, roomFor, roomForPictures, sentBefore, sentHash, type Arrived, type Picture } from "@/lib/server/issues-repo";
import { clientHome, rateLimit } from "@/lib/server/rate-limit";
import { printOf, tooManyLinks, workedFor } from "@/lib/server/own-check";
import { isPerson, reportsState, turnstile } from "@/lib/server/turnstile";
import { answer, forWebsite, fromWebsite, PERSON, readable, websiteOptions } from "@/lib/server/website-door";

export const OPTIONS = websiteOptions;

const HOUR = 3_600_000;
const MAX_BYTES = MAX_PICTURES * MAX_IMAGE_BYTES + 64 * 1024;
/** So many reports are in the server's memory at the same moment, one of each connection, and each has so long to arrive. */
const AT_ONCE = 4;
const ARRIVES_WITHIN = 30_000;
const reading = new Set<string>();

/**
 * GET /api/issues: what everybody may read, and whether a report can be sent. The website's Reports page asks it. The list is
 * there also while the form is closed.
 */
export async function GET() {
  const open = reportsState() === "open";
  const list: IssuesDto = { open, siteKey: (open && turnstile()?.siteKey) || null, issues: await publicList() };
  return Response.json(list, { headers: { ...forWebsite, "Cache-Control": "public, max-age=30, s-maxage=60" } });
}

/**
 * POST /api/issues (multipart/form-data, with the solved puzzles or Turnstile's answer in a header): a report, from anybody. It waits, hidden, until a
 * moderator has read it. The page made the secret key itself, so sending the same report again after a lost answer gives the same
 * id and no second report.
 */
export async function POST(req: Request) {
  if (!fromWebsite(req)) return answer({ error: "Forbidden" }, 403);
  if (reportsState() !== "open") return answer({ error: "Reports can't be sent here right now. Write us a mail instead." }, 503);
  const home = clientHome(req);
  const full = () => (reading.size >= AT_ONCE || reading.has(home) ? answer({ error: "Many are writing to us right now. Press Send again in a moment.", again: true }, 503, { "Retry-After": "10" }) : null);
  // Before anything is read: every try counts, also those that are refused later.
  const tries = await rateLimit(`issue-try:${home}`, 20, HOUR);
  if (!tries.ok) return answer({ error: "Too many tries from this connection. Try again later." }, 429, { "Retry-After": String(tries.retryAfterSec) });
  // Asked before Turnstile too, whose answer is good for one time only.
  const early = full();
  if (early) return early;
  const proof = req.headers.get(PERSON) ?? "";
  const print = turnstile() ? null : workedFor(proof);
  const person = turnstile() ? await isPerson(proof) : print ? "yes" : "no";
  if (person === "away") return answer({ error: "The check that you're a person doesn't answer. Try again in a moment.", again: true }, 503);
  if (person === "no") return answer({ error: "The check that you're a person has run out. Press Send again.", again: true }, 400);
  const late = full();
  if (late) return late;
  reading.add(home);
  try {
    return await take(req, home, print);
  } catch (err) {
    console.error("[issues] a report wasn't kept:", err instanceof Error ? err.name : "error");
    return answer({ error: "Your report couldn't be saved just now. Press Send again.", again: true }, 503, { "Retry-After": "10" });
  } finally {
    reading.delete(home);
  }
}

/** `print`: which report the puzzles were solved for; null when Turnstile was asked. */
async function take(req: Request, home: string, print: string | null): Promise<Response> {
  const form = await readForm(req, MAX_BYTES, "The pictures are too large", ARRIVES_WITHIN);
  if (form instanceof Response) return readable(form);
  if (!form) return answer({ error: "The report couldn't be read" }, 400);
  const parsed = newIssueSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return answer({ error: firstIssue(parsed.error) }, 400);
  const v = parsed.data;
  if (print && printOf(v.key) !== print) return answer({ error: "The check against spam doesn't fit this report. Press Send again.", again: true }, 400);
  if (v.kind !== "warning" && v.kind !== "security" && tooManyLinks(v.body, v.expected)) return answer({ error: "That's more links than we take, because of spam. Leave three at most." }, 400);

  const given = form.getAll("picture").filter((f): f is File => f instanceof File && f.size > 0);
  if (given.length > MAX_PICTURES) return answer({ error: `At most ${MAX_PICTURES} pictures` }, 400);
  if (given.some((f) => f.size > MAX_IMAGE_BYTES)) return answer({ error: "A picture is too large (max 2.5 MB)" }, 400);
  const files = await Promise.all(given.map(async (f) => new Uint8Array(await f.arrayBuffer())));

  const sent = sentHash(v, files);
  const arrived = (a: Arrived | { id: string; other: true }, without = false) => {
    // The key opens the earlier one, so its writer learns where it is.
    if ("other" in a) return answer({ error: "An earlier version of this report has arrived already.", other: a.id }, 409);
    // Also for one sent once more: whoever didn't get the first answer hasn't read it either, and the mail may still be owed.
    after(async () => {
      if (v.kind === "warning" || v.kind === "security") await tellModerators().catch((err: unknown) => console.error("[issues] nobody told by mail:", err instanceof Error ? err.name : "error"));
      await pruneIssues().catch(() => {});
    });
    return answer({ id: a.id, danger: a.danger || undefined, without: without || undefined }, a.again ? 200 : 201);
  };
  const before = await sentBefore(v, sent);
  if (before) return arrived(before);
  for (const [key, most, window] of [[`issue-home:${home}`, 5, 24 * HOUR], ["issue-all:", 300, 24 * HOUR]] as const) {
    // A wrong warning is heard also on a day when many write: it only has the limit of its own connection.
    if (key === "issue-all:" && v.kind === "warning") continue;
    const rl = await rateLimit(key, most, window);
    if (!rl.ok) return answer({ error: "That's as many reports as we take in a day from here. Write us a mail instead." }, 429, { "Retry-After": String(rl.retryAfterSec) });
  }
  const room = await roomFor(v.kind);
  if (!room.text) return answer({ error: "So many reports are waiting that we can't take more right now. Write us a mail instead." }, 503);

  // Last, and only for a person within the limits: drawing a picture anew is work.
  const pictures: Picture[] = [];
  const without = files.length > 0 && !(room.pictures && (await roomForPictures()));
  // What somebody says about a warning is worth more than its pictures: it's taken without them, and the page says so.
  if (without && v.kind !== "warning") return answer({ error: "We can't take pictures right now. Take them out and send your text." }, 503);
  if (!without)
    for (const f of files) {
      const p = await redraw(f);
      if (!p) return answer({ error: "A picture couldn't be read. JPEG, PNG and WebP work." }, 400);
      pictures.push(p);
    }
  return arrived(await createIssue(v, sent, pictures), without);
}
