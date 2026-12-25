import { cached } from "./cache";
import { nearestSites } from "../radar/site-utils";
import { withEmergencies } from "./emergencies";
import { withRealEnds } from "./real-ends";
import { parseLsrGeoJson } from "./storm-parse";
import { FIRST_DATE, RADAR_RANGE_KM, REPORT_RADIUS_MI, parsePointWarnings, parseStormAttrsCsv, stormDay, summarize, type StormHistory } from "./storm-history-parse";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson, upstreamText } from "./upstream";
import { trueNow } from "./true-time";

export type { StormHistory } from "./storm-history-parse";

const IEM = "https://mesonet.agron.iastate.edu";
/** A storm day whose window ended this long ago is settled: late reports have come in. */
const SETTLED_MS = 2 * 86_400_000;

const iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";
/** An IANA zone this runtime knows, or null. */
function validZone(tz: unknown): string | null {
  if (typeof tz !== "string" || !tz.includes("/")) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * GET /api/storm-history?lat=&lon=&date=YYYY-MM-DD: what storms did at one place on one storm day
 * (12:00 UTC to 12:00 UTC): the radar's hail estimates for cells that passed over, the storm reports
 * nearby and the warnings that covered it. Each archive is read on its own; one that fails is listed in
 * `missing` and the rest still show.
 */
export const stormHistoryFeed: Feed<StormHistory> = {
  path: "/api/storm-history",
  maxAge: (sp) => {
    const day = stormDay(sp.get("date"));
    return day && trueNow() - day.end > SETTLED_MS ? 86_400 : 600;
  },
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat and lon are required");
    const day = stormDay(sp.get("date"));
    if (!day) throw badParams(`date must be a day (YYYY-MM-DD) from ${FIRST_DATE} to today`);
    // ~1 km: neighbours share one cached report.
    const place = {
      lat: Math.round(p.lat * 100) / 100,
      lon: Math.round(p.lon * 100) / 100,
    };
    const settled = trueNow() - day.end > SETTLED_MS;

    return cached(`storm-history:${place.lat},${place.lon}:${day.date}`, settled ? 86_400_000 : 600_000, async () => {
      // IEM lists radars by their three-letter id (KPAH → PAH, TJUA → JUA).
      const sites = nearestSites(place, 4).filter((s) => s.distanceKm <= RADAR_RANGE_KM);
      const icao = new Map(sites.map((s) => [s.icao.slice(1), s.icao]));
      const radars = [...icao.keys()];

      const [cells, reports, warnings, timeZone] = await Promise.all([
        radars.length
          ? upstreamText(`${IEM}/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&radar=${radars.join(",")}&sts=${iso(day.start)}&ets=${iso(day.end)}&min_hail_size=0.25`, { timeoutMs: 30_000, picked: true }).then(
              parseStormAttrsCsv,
              () => null,
            )
          : Promise.resolve([]),
        upstreamJson<unknown>(`${IEM}/api/1/nws/lsrs_by_point.geojson?lat=${place.lat}&lon=${place.lon}&radius_miles=${REPORT_RADIUS_MI}&begints=${iso(day.start)}&endts=${iso(day.end)}`, {
          headers: { Accept: "application/geo+json, application/json" },
          timeoutMs: 20_000,
          picked: true,
        }).then(parseLsrGeoJson, () => null),
        upstreamJson<unknown>(`${IEM}/json/sbw_by_point.py?lat=${place.lat}&lon=${place.lon}&sdate=${dateOf(day.start)}&edate=${dateOf(day.end)}`, { timeoutMs: 20_000, picked: true }).then(
          // An extended one's real end, or the listed one when it can't be had: the rest of the report doesn't wait for it.
          (raw) => {
            const listed = parsePointWarnings(raw, day.start, day.end);
            return withRealEnds(listed).catch(() => listed).then(withEmergencies);
          },
          () => null,
        ),
        // The place's time zone, so the report reads in its local time.
        upstreamJson<{ timezone?: unknown }>(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&timezone=auto&forecast_days=1&current=temperature_2m`, {
          timeoutMs: 10_000,
          picked: true,
        }).then(
          (r) => validZone(r.timezone),
          () => null,
        ),
      ]);
      if (cells == null && reports == null && warnings == null) throw new Error("The storm archives couldn't be read");
      const history = summarize({
        place,
        day,
        cells,
        reports,
        warnings,
        radars: sites.map((s) => s.icao),
        timeZone,
      });
      if (history.hail) history.hail.radar = icao.get(history.hail.radar) ?? history.hail.radar;
      return history;
    });
  },
};
