import type { WeatherAlert } from "@/lib/api/types";
import { neighboursInReach } from "@/lib/abroad";
import { national } from "@/lib/feeds/alerts";
import { hazardsFeed } from "@/lib/feeds/hazards";
import { stormCellsFeed } from "@/lib/feeds/storm-cells";
import type { LatLon } from "@/lib/geo";
import { badRequest, errorResponse, jsonResponse } from "@/lib/server/respond";
import { onlyRainAt, rainKind } from "@/lib/only-rain";
import { lostStorm } from "@/lib/silent-radar";
import { stormWarned } from "@/lib/rotation-rule";
import { isRotating } from "@/lib/rotation-told";
import { incomingStorms, passingStorms, overhead, turningStorms, type StormEtaResponse } from "@/lib/storm-eta";
import { trueNow } from "@/lib/feeds/true-time";

/** The storms don't wait longer than this for the warnings. */
const WARNINGS_MS = 3_000;
/** A list older than this doesn't say what holds now. */
const OLD_MS = 5 * 60_000;
/** How far off a storm that comes within the hour can be. */
const COMES_KM = 160;

interface Known {
  alerts: readonly WeatherAlert[];
  known: boolean;
}
const NOT_KNOWN: Known = { alerts: [], known: false };

/** That list, or that it isn't known: it failed or takes too long. */
async function soon(list: Promise<Known>): Promise<Known> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Known>((done) => (timer = setTimeout(() => done(NOT_KNOWN), WARNINGS_MS)));
  return Promise.race([list.catch(() => NOT_KNOWN), late]).finally(() => clearTimeout(timer));
}

/** The official warnings around a place, near the border Canada's too, asked for only for a rotating storm. What isn't known is never taken for "none" (lib/rotation-rule). */
async function warnings(at: LatLon): Promise<Known> {
  const lists = [soon(national().then(({ alerts, updated }) => ({ alerts, known: trueNow() - Date.parse(updated) <= OLD_MS })))];
  if (neighboursInReach(at, COMES_KM).canada) lists.push(soon(hazardsFeed.load(new URLSearchParams("sources=eccc")).then(({ alerts, failed }) => ({ alerts, known: !failed.length }))));
  const all = await Promise.all(lists);
  return { alerts: all.flatMap((x) => x.alerts), known: all.every((x) => x.known) };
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
    const spins = incomingStorms(rotating, at, now, all, 1).length + passingStorms(rotating, at, now, all, 1).length > 0;
    // For the notifications: an ordinary storm's words are smaller, but not where an official warning holds, or may.
    const ask = spins || incomingStorms(cells, at, now, all, 1).some(rainKind);
    const { alerts, known } = ask ? await warnings(at) : NOT_KNOWN;
    const warned = stormWarned(alerts, now, known);
    const turning = turningStorms(cells, at, now, warned);
    // The notifications read `storms` alone, and call such a storm by its rain or hail: they say that it turns too.
    const onlyRain = onlyRainAt(at, alerts, now, () => known);
    const storms = incomingStorms(cells, at, now, warned).map((s) => (turning.some((x) => x.id === s.id) ? { ...s, turns: true as const } : onlyRain(s) ? { ...s, onlyRain: true as const } : s));
    const body: StormEtaResponse = { storms, passing: passingStorms(cells, at, now, warned), turning, ...overhead(cells, at, now), lost: lostStorm(cells, at, now), updated };
    // One made without the warnings is only for now.
    return jsonResponse(body, ask && !known ? 15 : 120);
  } catch (err) {
    return errorResponse(err);
  }
}
