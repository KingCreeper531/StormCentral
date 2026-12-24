import { HttpError } from "../api/http";
import { distanceToGeometryKm, haversineKm, type PolygonalGeometry } from "../geo";
import { BESIDE_MIN, EDGE_KM, PASSING_KM, PASSING_MIN, SO_FAR_MS, whatCame, whatOf, type WhatCame } from "../what-came";
import { CAME_FIRST_YEAR, isCameKind, type WarningKey } from "../what-came-key";
import { cached } from "./cache";
import { iemTime, parseLsrGeoJson } from "./storm-parse";
import type { StormReport } from "./storm-reports";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, upstreamJson } from "./upstream";

const IEM = "https://mesonet.agron.iastate.edu";
const MIN = 60_000;
const DAY = 86_400_000;

const get = (path: string) => upstreamJson<unknown>(`${IEM}${path}`, { timeoutMs: 20_000, picked: true });

function readKey(sp: URLSearchParams): WarningKey {
  const [wfo, kind] = [sp.get("wfo") ?? "", sp.get("kind") ?? ""];
  const [year, number] = [Number(sp.get("year")), Number(sp.get("number"))];
  if (!/^[A-Z]{3}$/.test(wfo) || !isCameKind(kind)) throw badParams("wfo and kind (TO, SV, FF) are required");
  if (!Number.isInteger(year) || year < CAME_FIRST_YEAR || year > new Date(trueNow()).getUTCFullYear() || !Number.isInteger(number) || number < 1 || number > 9999) throw badParams("year and number must name a warning");
  return { wfo, year, kind, number };
}

/** The Weather Service's own pages about some of the worst days, which say more than any count: when, how far around where, and for some only that office's warnings. */
const PAGES: readonly { from: string; to: string; lat: number; lon: number; km: number; wfo?: string; page: string }[] = [
  { from: "2011-04-27T10:00Z", to: "2011-04-28T06:00Z", lat: 33.5, lon: -86.8, km: 200, page: "https://www.weather.gov/bmx/event_04272011" },
  { from: "2011-05-22T20:00Z", to: "2011-05-23T04:00Z", lat: 37.08, lon: -94.51, km: 100, page: "https://www.weather.gov/sgf/news_events_2011may22" },
  { from: "2013-05-20T18:00Z", to: "2013-05-21T04:00Z", lat: 35.33, lon: -97.49, km: 200, page: "https://www.weather.gov/oun/events-20130520" },
  { from: "2013-05-31T20:00Z", to: "2013-06-01T10:00Z", lat: 35.5, lon: -97.8, km: 150, page: "https://www.weather.gov/oun/events-20130531" },
  { from: "2019-03-03T18:00Z", to: "2019-03-04T02:00Z", lat: 32.5, lon: -85.2, km: 150, page: "https://www.weather.gov/bmx/event_03032019" },
  { from: "2020-03-03T04:00Z", to: "2020-03-03T10:00Z", lat: 36.16, lon: -86.2, km: 120, page: "https://www.weather.gov/ohx/20200303" },
  { from: "2020-08-10T15:00Z", to: "2020-08-10T23:00Z", lat: 41.8, lon: -91, km: 200, page: "https://www.weather.gov/dvn/summary_081020" },
  { from: "2021-09-01T15:00Z", to: "2021-09-02T08:00Z", lat: 40.1, lon: -75, km: 90, wfo: "PHI", page: "https://www.weather.gov/phi/eventreview20210901" },
  { from: "2021-12-11T00:00Z", to: "2021-12-11T09:00Z", lat: 36.9, lon: -88.4, km: 200, page: "https://www.weather.gov/pah/December-10th-11th-2021-Tornado" },
  { from: "2022-07-26T12:00Z", to: "2022-07-30T12:00Z", lat: 37.45, lon: -83.2, km: 80, page: "https://www.weather.gov/jkl/July2022Flooding" },
  { from: "2024-09-26T00:00Z", to: "2024-09-28T00:00Z", lat: 35.45, lon: -82.3, km: 60, wfo: "GSP", page: "https://www.weather.gov/gsp/20240926-20240927_flood_eventSum" },
  { from: "2024-09-26T00:00Z", to: "2024-09-28T00:00Z", lat: 36.2, lon: -82.8, km: 80, wfo: "MRX", page: "https://www.weather.gov/mrx/Hurricane_Helene" },
];
const pageOf = (outline: PolygonalGeometry, issued: string, wfo: string): string | null => {
  const at = Date.parse(issued);
  return PAGES.find((p) => (!p.wfo || p.wfo === wfo) && at >= Date.parse(p.from) && at <= Date.parse(p.to) && distanceToGeometryKm(outline, p) <= p.km)?.page ?? null;
};

/** The outline a warning began with. */
export function outlineOf(raw: unknown): PolygonalGeometry | null {
  const list = (raw as { features?: { geometry?: PolygonalGeometry | null }[] } | null)?.features;
  const g = Array.isArray(list) ? list[0]?.geometry : null;
  return g && (g.type === "Polygon" || g.type === "MultiPolygon") && Array.isArray(g.coordinates) && g.coordinates.length ? g : null;
}

/** A circle around an outline: its middle, and the miles to its farthest corner. */
export function around(g: PolygonalGeometry): { lat: number; lon: number; miles: number } {
  const corners = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap((p) => p[0] ?? []) as [number, number][];
  const middle = (i: 0 | 1) => (Math.min(...corners.map((c) => c[i])) + Math.max(...corners.map((c) => c[i]))) / 2;
  const [lon, lat] = [middle(0), middle(1)];
  const km = Math.max(...corners.map(([x, y]) => haversineKm({ lat, lon }, { lat: y, lon: x })));
  return { lat, lon, miles: Math.ceil((km + EDGE_KM) / 1.609344) + 1 };
}

const iso = (t: number) => `${new Date(t).toISOString().slice(0, 19)}Z`;

/** Whether a tornado warning other than this one held the report's spot at its time. */
async function warnedElsewhere(r: StormReport, own: WarningKey): Promise<boolean> {
  const at = Date.parse(r.time);
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const raw = (await get(`/json/sbw_by_point.py?lat=${r.lat.toFixed(3)}&lon=${r.lon.toFixed(3)}&sdate=${day(at - DAY)}&edate=${day(at + DAY)}`)) as { sbws?: unknown };
  if (!Array.isArray(raw?.sbws)) throw new HttpError("The warnings archive sent something else", 502);
  return (raw.sbws as Record<string, unknown>[]).some((w) => {
    const [from, to] = [iemTime(w?.issue), iemTime(w?.expire)];
    return !!from && !!to && w.phenomena === "TO" && w.significance === "W" && !(own.kind === "TO" && w.eventid === own.number && w.wfo === own.wfo) && Date.parse(from) <= at && at <= Date.parse(to);
  });
}

/** Everything about one warning from IEM's archive. Whatever part can't be read, there's no half answer: a missing part would read as "nothing". */
export async function loadWhatCame(key: WarningKey): Promise<WhatCame> {
  const q = `wfo=${key.wfo}&year=${key.year}&phenomena=${key.kind}&significance=W&etn=${key.number}`;
  const [event, shape] = await Promise.all([get(`/json/vtec_event.py?${q}`), get(`/geojson/vtec_event.py?${q}&sbw=1&lsrs=0`)]);
  const e = event as { event_exists?: unknown; utc_issue?: unknown; utc_expire?: unknown } | null;
  if (e?.event_exists === false) throw new HttpError("There's no such warning in the archive.", 404);
  const [issued, ended, outline] = [iemTime(e?.utc_issue), iemTime(e?.utc_expire), outlineOf(shape)];
  if (!issued || !ended || !outline) throw new HttpError("The warnings archive sent something else", 502);
  if (Date.parse(ended) > trueNow()) throw new HttpError("This warning is still in effect.", 409);
  const c = around(outline);
  const list = await get(
    `/api/1/nws/lsrs_by_point.geojson?lat=${c.lat.toFixed(4)}&lon=${c.lon.toFixed(4)}&radius_miles=${c.miles + Math.ceil(PASSING_KM / 1.609344)}&begints=${iso(Date.parse(issued) - PASSING_MIN * MIN)}&endts=${iso(Date.parse(ended) + (BESIDE_MIN + 1) * MIN)}`,
  );
  if (!Array.isArray((list as { features?: unknown } | null)?.features)) throw new HttpError("The storm reports archive sent something else", 502);
  const reports = parseLsrGeoJson(list);
  // Only the tornadoes just before and after are asked about, a handful at most.
  const from = iso(Date.parse(issued) - (BESIDE_MIN + 1) * MIN);
  const beside = reports.filter((r) => key.kind === "TO" && whatOf(r) === "tornado" && ((r.time < issued && r.time >= from) || r.time > ended) && distanceToGeometryKm(outline, r) <= EDGE_KM);
  const warned = new Map(await Promise.all(beside.map(async (r) => [r.id, await warnedElsewhere(r, key)] as const)));
  return whatCame({ kind: key.kind, issued, ended, outline }, reports, (r) => warned.get(r.id) ?? false, pageOf(outline, issued, key.wfo));
}

/** How long an answer holds, s: reports keep coming in, most in the first day, corrections for weeks. */
export const holds = (ended: string, now: number) => (now - Date.parse(ended) < SO_FAR_MS ? 600 : now - Date.parse(ended) < 14 * DAY ? 3600 : 86_400);

/** GET /api/what-came?wfo=OUN&year=2013&kind=TO&number=24: what was reported inside a warning that's over. */
export const whatCameFeed: Feed<WhatCame> = {
  path: "/api/what-came",
  maxAge: (_, data) => holds((data as WhatCame).ended, trueNow()),
  async load(sp) {
    const key = readKey(sp);
    return cached(`what-came:${key.wfo}-${key.year}-${key.kind}-${key.number}`, 600_000, () => loadWhatCame(key));
  },
};
