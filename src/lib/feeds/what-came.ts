import { HttpError } from "../api/http";
import { distanceToGeometryKm, haversineKm, type PolygonalGeometry } from "../geo";
import { BESIDE_MIN, EDGE_KM, SO_FAR_MS, whatCame, whatOf, type WhatCame } from "../what-came";
import { isCameKind, type WarningKey } from "../what-came-key";
import { cached } from "./cache";
import { iemTime, parseLsrGeoJson } from "./storm-parse";
import type { StormReport } from "./storm-reports";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, upstreamJson } from "./upstream";

const IEM = "https://mesonet.agron.iastate.edu";
const MIN = 60_000;
const DAY = 86_400_000;
/** Storm-based outlines began in October 2007; the storm history begins with the year after. */
const FIRST_YEAR = 2008;

const get = (path: string) => upstreamJson<unknown>(`${IEM}${path}`, { timeoutMs: 20_000, picked: true });

function readKey(sp: URLSearchParams): WarningKey {
  const [wfo, kind] = [sp.get("wfo") ?? "", sp.get("kind") ?? ""];
  const [year, number] = [Number(sp.get("year")), Number(sp.get("number"))];
  if (!/^[A-Z]{3}$/.test(wfo) || !isCameKind(kind)) throw badParams("wfo and kind (TO, SV, FF) are required");
  if (!Number.isInteger(year) || year < FIRST_YEAR || year > new Date(trueNow()).getUTCFullYear() || !Number.isInteger(number) || number < 1 || number > 9999) throw badParams("year and number must name a warning");
  return { wfo, year, kind, number };
}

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
  if (e?.event_exists === false) throw new HttpError("There's no such warning in the archive", 404);
  const [issued, ended, outline] = [iemTime(e?.utc_issue), iemTime(e?.utc_expire), outlineOf(shape)];
  if (!issued || !ended || !outline) throw new HttpError("The warnings archive sent something else", 502);
  if (Date.parse(ended) > trueNow()) throw new HttpError("This warning is still in effect", 409);
  const c = around(outline);
  const list = await get(
    `/api/1/nws/lsrs_by_point.geojson?lat=${c.lat.toFixed(4)}&lon=${c.lon.toFixed(4)}&radius_miles=${c.miles}&begints=${iso(Date.parse(issued) - (BESIDE_MIN + 1) * MIN)}&endts=${iso(Date.parse(ended) + (BESIDE_MIN + 1) * MIN)}`,
  );
  if (!Array.isArray((list as { features?: unknown } | null)?.features)) throw new HttpError("The storm reports archive sent something else", 502);
  const reports = parseLsrGeoJson(list);
  // Only the tornadoes just before and after are asked about, a handful at most.
  const beside = reports.filter((r) => key.kind === "TO" && whatOf(r) === "tornado" && (r.time < issued || r.time > ended) && distanceToGeometryKm(outline, r) <= EDGE_KM);
  const warned = new Map(await Promise.all(beside.map(async (r) => [r.id, await warnedElsewhere(r, key)] as const)));
  return whatCame({ kind: key.kind, issued, ended, outline }, reports, (r) => warned.get(r.id) ?? false);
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
