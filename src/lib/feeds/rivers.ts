import { HttpError, isTransient, qs } from "../api/http";
import type { RiverSite, RiversResponse } from "../api/types";
import type { LatLon } from "../geo";
import { addUsgsHistory, parseUsgsIv, parseUsgsOgcLatest, waterDataId } from "./parse";
import { cached, refreshing } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

/**
 * USGS stream gauges. USGS turns its old service (WaterServices) off on
 * February 22, 2027, and slows it down on purpose before that, in steps: 10
 * seconds a request from January 11, 30 from January 25, 60 from February 1
 * (waterdata.usgs.gov/blog/wdfn-waterservices-degradation). Our server waited
 * 11 to 25 seconds for it in December 2026, however small the area asked for.
 * So its successor, the Water Data API, is asked first: three small requests
 * for a new place, one to refresh it. The old one helps out while it's there.
 */
const WATER_DATA = "https://api.waterdata.usgs.gov/ogcapi";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const oneOf = (field: string, values: string[]) => `${field} IN (${values.map((v) => `'${v}'`).join(",")})`;
/** Flow, stage and water temperature. */
const CODES = ["00060", "00065", "00010"];
/** Rivers, canals, ditches and tidal streams: WaterServices' siteType=ST. */
const STREAMS = ["ST", "ST-CA", "ST-DCH", "ST-TS"];

const overLimit = (err: unknown) => err instanceof HttpError && err.status === 429;
/** After it said we asked too often, the Water Data API is left alone for this long. */
const REST_MS = 5 * 60_000;
let restUntil = 0;

/**
 * The Water Data API answers 50 requests an hour for our whole server (1,000
 * with a free key, which the app doesn't have). So a refused one isn't
 * repeated, and none are sent for a while after it.
 */
async function askWaterData(path: string, timeoutMs?: number): Promise<unknown> {
  const busy = new HttpError("The river gauge service is busy. Try again in a few minutes.", 429);
  if (Date.now() < restUntil) throw busy;
  try {
    return await upstreamJson(`${WATER_DATA}/${path}`, { timeoutMs, mayPass: (err) => isTransient(err) && !overLimit(err) });
  } catch (err) {
    if (!overLimit(err)) throw err;
    restUntil = Date.now() + REST_MS;
    throw busy;
  }
}

/** A question to the Water Data API, in its filter language (CQL). */
const waterData = (collection: string, filter: string, params: Record<string, string | number>) =>
  askWaterData(`v1/collections/${collection}/items?${qs({ f: "json", "filter-lang": "cql-text", filter, ...params })}`, 8_000);

/** Every gauge's newest readings in the box, of any type of water. */
const latestReadings = (bbox: string) => askWaterData(`v0/collections/latest-continuous/items?f=json&limit=500&bbox=${bbox}&parameter_code=${CODES}`);

async function fromWaterData(bbox: string, center: LatLon, radiusKm: number): Promise<RiversResponse> {
  const near = (raw: unknown) => parseUsgsOgcLatest(raw, center).filter((s) => s.distanceKm <= radiusKm);
  let justFound = false;
  // Which gauges are near hardly changes: kept an hour, so a refresh costs one request.
  let sites = await cached(`usgs-gauges:${center.lat}:${center.lon}:${radiusKm}`, HOUR, async () => {
    const found = near(await waterData("latest-continuous", `${oneOf("parameter_code", CODES)} AND ${oneOf("site_type_code", STREAMS)}`, { bbox, limit: 5000 }));
    // "No gauges" is only believed when the plain list, without the filter, has none either.
    if (!found.length && near(await latestReadings(bbox)).length) throw new Error("USGS Water Data: gauges here, but none by type");
    justFound = true;
    return found;
  });
  if (!sites.length) return { sites, source: "usgs-ogc" };
  // The readings that came with a kept list aren't the river now.
  if (!justFound) sites = sites.map((s) => ({ ...s, discharge: null, gageHeight: null, waterTemp: null }));
  const ids = sites.map((s) => waterDataId(s.id));
  const [history, names] = await Promise.all([
    waterData("continuous", `${oneOf("monitoring_location_id", ids)} AND ${oneOf("parameter_code", CODES)}`, {
      time: "P2D",
      limit: 50_000,
      properties: "monitoring_location_id,parameter_code,time_series_id,time,value,unit_of_measure",
    }),
    // A gauge's name doesn't change.
    cached(`usgs-names:${ids}`, 30 * DAY, () => waterData("monitoring-locations", oneOf("id", ids), { properties: "monitoring_location_name", skipGeometry: "true", limit: 100 }), { persist: true }),
  ]);
  const full = addUsgsHistory(sites, history, names).filter((s) => s.discharge || s.gageHeight);
  if (!full.some((s) => (s.discharge ?? s.gageHeight)!.series.length > 1)) throw new Error("USGS Water Data: no history in the answer");
  return { sites: full, source: "usgs-ogc" };
}

/**
 * WaterServices, and when it fails or takes over 20 seconds, the newest
 * readings alone, without names or history. When those can't be had either
 * (our hourly limit), WaterServices has as long as it needs in its last weeks.
 */
function fromWaterServices(bbox: string, center: LatLon, radiusKm: number): Promise<RiversResponse> {
  const near = (sites: RiverSite[]) => sites.filter((s) => s.distanceKm <= radiusKm);
  const full = upstreamJson(`https://waterservices.usgs.gov/nwis/iv/?format=json&bBox=${bbox}&parameterCd=${CODES}&siteType=ST&siteStatus=active&period=P2D`, { timeoutMs: 90_000 });
  return sooner<RiversResponse>(
    20_000,
    full.then((raw) => ({ sites: near(parseUsgsIv(raw, center)), source: "usgs-iv" })),
    async () => ({ sites: near(parseUsgsOgcLatest(await latestReadings(bbox), center)), source: "usgs-ogc" }),
  );
}

/** `first`'s answer; when it fails, or takes longer than `waitMs`, `second` is asked as well and the first answer counts. */
function sooner<T>(waitMs: number, first: Promise<T>, second: () => Promise<T>): Promise<T> {
  const start = new Promise<void>((go) => {
    const timer = setTimeout(go, waitMs);
    first.then(
      () => clearTimeout(timer),
      () => {
        clearTimeout(timer);
        go();
      },
    );
  });
  return Promise.any([first, start.then(second)]).catch((err: AggregateError) => {
    throw err.errors[1];
  });
}

/** `lat` & `lon`: nearest USGS stream gauges with 48 h history. */
export const riversFeed: Feed<RiversResponse> = {
  path: "/api/rivers",
  // An older copy isn't kept anywhere else: the new one is there in a moment.
  maxAge: (_sp, data) => ((data as RiversResponse | null)?.refreshing ? 0 : 600),
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    // Snap to a 0.1° grid so nearby users share the cache entry.
    const lat = Math.round(p.lat * 10) / 10;
    const lon = Math.round(p.lon * 10) / 10;
    // Search radius (km), 10–150; the box is sized to it and gauges outside the circle are dropped.
    const radiusKm = Math.round(Math.min(150, Math.max(10, Number(sp.get("radiusKm")) || 60)));
    const dLat = radiusKm / 111;
    const dLon = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
    const bbox = [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(3)).join(",");
    // Distances from the cell's centre, so everyone sharing the cached entry sees the same list.
    const center = { lat, lon };
    const key = `rivers:${lat}:${lon}:${radiusKm}`;
    const answer = await cached(key, 10 * 60_000, () => sooner(4_000, fromWaterData(bbox, center, radiusKm), () => fromWaterServices(bbox, center, radiusKm)), {
      // Gauges report every 15 minutes and send it on about once an hour: a copy up to half an hour old, for the seconds until the new one is in.
      behindMs: 20 * 60_000,
    });
    return refreshing(key) ? { ...answer, refreshing: true } : answer;
  },
};
