import { national } from "@/lib/feeds/alerts";
import { stormCellsFeed } from "@/lib/feeds/storm-cells";
import { badRequest, errorResponse, jsonResponse } from "@/lib/server/respond";
import { hangsOnWarning, stormWarned } from "@/lib/rotation-rule";
import { incomingStorms, passingStorms, turningStorms, type StormEtaResponse } from "@/lib/storm-eta";
import { trueNow } from "@/lib/feeds/true-time";

/** The storms don't wait longer than this for the warnings. */
const WARNINGS_MS = 3_000;

/** The official warnings, asked for only when a rotation's word hangs on them. Without them it doesn't lead (lib/rotation-rule). */
async function warnings() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<[]>((done) => (timer = setTimeout(() => done([]), WARNINGS_MS)));
  return Promise.race([national().then((a) => a.alerts, () => []), late]).finally(() => clearTimeout(timer));
}

/**
 * GET /api/storm-eta?lat&lon → StormEtaResponse: strong radar storm cells
 * heading for the point within the hour (NEXRAD storm tracking via IEM), and
 * apart from them, rotating ones that will only pass nearby.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get("lat"));
  const lon = Number(sp.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return badRequest("lat/lon required");
  try {
    const { cells, updated } = await stormCellsFeed.load(new URLSearchParams());
    const now = trueNow();
    const at = { lat, lon };
    const [unsure, all] = [cells.filter(hangsOnWarning), () => true];
    const ask = incomingStorms(unsure, at, now, all, 1).length + passingStorms(unsure, at, now, all, 1).length > 0;
    const warned = stormWarned(ask ? await warnings() : [], now);
    const body: StormEtaResponse = { storms: incomingStorms(cells, at, now, warned), passing: passingStorms(cells, at, now, warned), turning: turningStorms(cells, at, now, warned), updated };
    return jsonResponse(body, 120);
  } catch (err) {
    return errorResponse(err);
  }
}
