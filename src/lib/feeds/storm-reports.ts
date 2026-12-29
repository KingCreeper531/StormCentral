import { cached } from "./cache";
import { archiveMaxAge, archiveTime } from "../radar/archive";
import { IEM_LSR, lsrWindow, parseHours, parseLsrGeoJson } from "./storm-parse";
import { reportsNear } from "../nearby-reports";
import type { Feed } from "./types";
import { badParams, featuresOf, parseLatLon, upstreamJson } from "./upstream";
import { trueNow } from "./true-time";

/** Report categories we style and filter on (from the NWS LSR type text). */
export type StormReportKind = "tornado" | "funnel" | "hail" | "wind" | "wind-damage" | "flood" | "rain" | "snow" | "other";

/** One official NWS Local Storm Report. */
export interface StormReport {
  id: string;
  /** ISO time the event was observed (UTC). */
  time: string;
  kind: StormReportKind;
  /** NWS type text as issued, e.g. "TSTM WND GST", "HAIL". */
  typeText: string;
  magnitude: number | null;
  /** Unit of `magnitude`, e.g. "INCH", "MPH". */
  unit: string | null;
  /** True when the magnitude was measured rather than estimated. */
  measured: boolean | null;
  place: string;
  county: string | null;
  state: string | null;
  /** Who reported it, e.g. "TRAINED SPOTTER". */
  source: string | null;
  remark: string | null;
  wfo: string | null;
  lat: number;
  lon: number;
}

export interface StormReportsResponse {
  reports: StormReport[];
  hours: number;
  updated: string;
  /** The country's current list: what to call it when asking what's new since (lib/report-changes.ts). */
  version?: string;
  /** Asked for around a place, and there are none: the nearest one there is, if it isn't across the continent. */
  nearest?: StormReport;
}

/** Around a place: whole tenths of a degree, so neighbours share an answer, and this much more on every side to make up for it. */
const SNAP_KM = 10;
const snap = (v: number) => Math.round(v * 10) / 10;

/** Iowa Environmental Mesonet's archive of NWS local storm reports (sts/ets in UTC). */

/**
 * `hours=1..24` (default 6): official NWS local storm reports, CONUS. With `lat`, `lon` and `radiusKm`, only those
 * around that place, for pages without a national map: a day has a thousand of them.
 */
export const stormReportsFeed: Feed<StormReportsResponse> = {
  path: "/api/storm-reports",
  // Late reports keep coming in for a day.
  maxAge: (sp) => archiveMaxAge(sp.get("end"), 120, 86_400_000),
  async load(sp) {
    const hours = parseHours(sp.get("hours"));
    if (hours == null) throw badParams("hours must be a number from 1 to 24");
    // `end` (an ISO time): the reports of the hours before it, from the archive.
    const past = sp.get("end");
    const archive = past ? archiveTime(past) : null;
    if (past && archive == null) throw badParams("end must be a time from 1995 to now");
    const place = parseLatLon(sp);
    if (!place && (sp.has("lat") || sp.has("lon"))) throw badParams("lat/lon must be a place");
    const radiusKm = Math.min(500, Math.max(10, Number(sp.get("radiusKm")) || 160)) + SNAP_KM;
    // The window rounds to 2 minutes, so clients polling together share one upstream request.
    const { sts, ets } = lsrWindow(archive ?? trueNow(), hours);
    const all = await cached(`lsr:${sts}:${ets}`, archiveMaxAge(past, 120, 86_400_000) * 1000, async (): Promise<StormReportsResponse> => {
      const raw = await upstreamJson<{ features?: object[] }>(`${IEM_LSR}?sts=${sts}&ets=${ets}`, {
        headers: { Accept: "application/geo+json, application/json" },
        timeoutMs: 20_000,
        picked: archive != null,
      });
      featuresOf(raw); // an answer without a list doesn't say that there are none
      return { reports: parseLsrGeoJson(raw), hours, updated: new Date(trueNow()).toISOString() };
    });
    return place ? { ...all, ...reportsNear(all.reports, { lat: snap(place.lat), lon: snap(place.lon) }, radiusKm) } : all;
  },
};
