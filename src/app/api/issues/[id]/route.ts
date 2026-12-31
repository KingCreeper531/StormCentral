import { publicIssue } from "@/lib/server/issues-repo";
import { turnstile } from "@/lib/server/turnstile";
import { answer, forWebsite, websiteOptions } from "@/lib/server/website-door";

export const OPTIONS = websiteOptions;

/** GET /api/issues/ID: one report everybody may read, with its answers. One that isn't let through is "not found" like any other. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const issue = turnstile() && /^[a-z0-9]{12}$/.test(id) ? await publicIssue(id) : null;
  if (!issue) return answer({ error: "There's no such report" }, 404);
  return Response.json(issue, { headers: { ...forWebsite, "Cache-Control": "public, max-age=30, s-maxage=60" } });
}
