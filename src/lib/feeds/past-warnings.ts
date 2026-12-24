import { cached } from "./cache";
import { parsePastWarnings, type PastWarnings } from "./past-warnings-parse";
import { FIRST_DATE } from "./storm-history-parse";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

const DAY_MS = 86_400_000;

/** GET /api/past-warnings?lat=&lon=: the days since 2008 with a storm warning that covered the place, newest first. */
export const pastWarningsFeed: Feed<PastWarnings> = {
  path: "/api/past-warnings",
  maxAge: 3600,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat and lon are required");
    // About 1 km, like the report of one day.
    const place = { lat: Math.round(p.lat * 100) / 100, lon: Math.round(p.lon * 100) / 100 };
    return cached(`past-warnings:${place.lat},${place.lon}`, 3_600_000, async () => {
      // The end date isn't included: tomorrow, so that today's are in.
      const until = new Date(Date.now() + 2 * DAY_MS).toISOString().slice(0, 10);
      const raw = await upstreamJson<unknown>(`https://mesonet.agron.iastate.edu/json/sbw_by_point.py?lat=${place.lat}&lon=${place.lon}&sdate=${FIRST_DATE}&edate=${until}`, { picked: true, timeoutMs: 30_000 });
      return { place, days: parsePastWarnings(raw) };
    });
  },
};
