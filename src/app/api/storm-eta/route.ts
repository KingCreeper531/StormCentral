import type { WeatherAlert } from "@/lib/api/types";
import { national } from "@/lib/feeds/alerts";
import { stormCellsFeed } from "@/lib/feeds/storm-cells";
import { badRequest, errorResponse, jsonResponse } from "@/lib/server/respond";
import { isRotating, stormWarned } from "@/lib/rotation-rule";
import { incomingStorms, passingStorms, turningStorms, type StormEtaResponse } from "@/lib/storm-eta";
import { trueNow } from "@/lib/feeds/true-time";

/** The storms don't wait longer than this for the warnings. */
const WARNINGS_MS = 3_000;

/** A list older than this doesn't say what holds now. */
const OLD_MS = 5 * 60_000;
const NOT_KNOWN: { alerts: WeatherAlert[]; known: boolean } = { alerts: [], known: false };

/** The official warnings, asked for only for a rotating storm. When they can't be had it leads only by itself, and nothing calm is said of it (lib/rotation-rule). */
async function warnings() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof NOT_KNOWN>((done) => (timer = setTimeout(() => done(NOT_KNOWN), WARNINGS_MS)));
  return Promise.race([national().then(({ alerts, updated }) => ({ alerts, known: trueNow() - Date.parse(updated) <= OLD_MS }), () => NOT_KNOWN), late]).finally(() => clearTimeout(timer));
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
    const rotating = cells.filter(isRotating);
    const all = { inside: () => true, clear: () => false };
    const ask = incomingStorms(rotating, at, now, all, 1).length + passingStorms(rotating, at, now, all, 1).length > 0;
    const { alerts, known } = ask ? await warnings() : NOT_KNOWN;
    const warned = stormWarned(alerts, now, known);
    const body: StormEtaResponse = { storms: incomingStorms(cells, at, now, warned), passing: passingStorms(cells, at, now, warned), turning: turningStorms(cells, at, now, warned), updated };
    return jsonResponse(body, 120);
  } catch (err) {
    return errorResponse(err);
  }
}
