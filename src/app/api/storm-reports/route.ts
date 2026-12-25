import { LSR_HOURS } from "@/lib/early";
import { parseHours } from "@/lib/feeds/storm-parse";
import { stormReportsFeed } from "@/lib/feeds/storm-reports";
import { feedRoute } from "@/lib/server/feed-route";
import { ReportVersions } from "@/lib/server/report-versions";
import { errorResponse, packedJsonResponse } from "@/lib/server/respond";

const whole = feedRoute(stormReportsFeed);
const versions = new ReportVersions();
/** Those of a place are few, and those of the past don't change. */
const OTHERS = ["lat", "lon", "end"];

/**
 * GET /api/storm-reports?hours=6: official NWS local storm reports. The country's current list has a `version`; with
 * `&have=<version>` the answer is only what's new since (lib/report-changes.ts). Not on Vercel, where no server stays up
 * to remember what it sent.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  // Only Radar's own list has versions: other hours would push its out.
  if (process.env.VERCEL || OTHERS.some((p) => params.has(p)) || parseHours(params.get("hours")) !== LSR_HOURS) return whole(req);
  try {
    const list = await stormReportsFeed.load(params);
    return await packedJsonResponse(req, versions.since(list, params.get("have")), (stormReportsFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(params, list));
  } catch (err) {
    return errorResponse(err);
  }
}
