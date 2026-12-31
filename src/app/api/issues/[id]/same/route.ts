import { sameHere } from "@/lib/server/issues-repo";
import { clientHome, rateLimit } from "@/lib/server/rate-limit";
import { answer, fromWebsite, websiteOptions } from "@/lib/server/website-door";

export const OPTIONS = websiteOptions;

/** POST /api/issues/ID/same: "Happens to me too". A hint for us, never shown: without accounts no such number can be trusted. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!fromWebsite(req)) return answer({ error: "Forbidden" }, 403);
  const { id } = await ctx.params;
  if (!/^[a-z0-9]{12}$/.test(id)) return answer({ error: "There's no such report" }, 404);
  const home = clientHome(req);
  const DAY = 86_400_000;
  // A second press counts for nothing, and isn't told.
  if (!(await rateLimit(`issue-same-day:${home}`, 20, DAY)).ok || !(await rateLimit(`issue-same:${id} ${home}`, 1, DAY)).ok) return answer({ ok: true });
  return (await sameHere(id)) ? answer({ ok: true }) : answer({ error: "There's no such report" }, 404);
}
