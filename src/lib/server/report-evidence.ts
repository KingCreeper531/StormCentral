import "server-only";
import { calledEvent } from "../alerts";
import { alertsFeed } from "../feeds/alerts";
import { cached } from "../feeds/cache";
import { noaaTimesFeed } from "../feeds/radar";
import { stormCellsFeed } from "../feeds/storm-cells";
import { stormReportsFeed } from "../feeds/storm-reports";
import { upstreamJson, USER_AGENT } from "../feeds/upstream";
import type { LatLon } from "../geo";
import { valueFromColor } from "../pro/sample";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { NOAA_GEOSERVER } from "../radar/noaa";
import { WIDE_KM, type EchoField, type Evidence, type Station } from "../report-check";
import { boxAround, nearestLightningKm } from "./lightning";
import { decodePng } from "./png";

/**
 * What the info checker goes by, from the sources the app already has: storm cells, warnings and official reports come
 * out of the same caches the map is served from; the radar mosaic around the place is one small picture (6 kB).
 */

const MIN = 60_000;
/** Each source gets this long; one that takes longer counts as missing. */
const WAIT_MS = 8_000;

export type Alerts = NonNullable<Evidence["alerts"]>;

export interface Sources {
  cells(): Promise<Evidence["cells"]>;
  /** The warnings with a shape, everywhere. */
  warnings(): Promise<Alerts>;
  /** Warnings and advisories for whole counties, at one place: winter, wind and floods come that way. */
  warningsAt(p: LatLon): Promise<Alerts>;
  officials(): Promise<Evidence["officials"]>;
  /** The mosaic nearest to a time, or null when there is none within 20 minutes of it. */
  echo(p: LatLon, at: number): Promise<EchoField | null>;
  lightning(p: LatLon): Promise<number | null>;
  stations(p: LatLon): Promise<Station[]>;
  /** The forecast's temperature for that very place at a time, and how high it lies. */
  spot(p: LatLon, at: number): Promise<Evidence["spot"]>;
}

/* ---------- The radar mosaic ---------- */

export const FIELD_PX = 100;
const FIELD_KM = WIDE_KM + 10;
/** Where the mosaic covers everything within FIELD_KM of a place. */
const inMosaic = (p: LatLon) => p.lat > 21.5 && p.lat < 53 && p.lon > -128 && p.lon < -62;

const known = new Map<number, number>();
/** dBZ of a pixel in the server's colours; -99 for a see-through one or a colour that isn't on the scale. */
function dbzOf(r: number, g: number, b: number, a: number): number {
  if (a < 128) return -99;
  const key = (r << 16) | (g << 8) | b;
  let v = known.get(key);
  if (v === undefined) {
    const m = valueFromColor([r, g, b], NOAA_REFLECTIVITY.stops);
    v = m && m.distance < 24 ? Math.round(m.value) : -99;
    if (known.size < 4096) known.set(key, v);
  }
  return v;
}

export function echoField(png: Uint8Array, at: number, radiusKm = FIELD_KM): EchoField {
  const { width, height, rgba } = decodePng(png);
  if (width !== height) throw new Error("the mosaic isn't square");
  const dbz = new Int8Array(width * height);
  for (let i = 0; i < dbz.length; i++) dbz[i] = dbzOf(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!, rgba[i * 4 + 3]!);
  return { at, radiusKm, size: width, dbz };
}

export const mosaicUrl = (p: LatLon, time: string) =>
  `${NOAA_GEOSERVER}/conus/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png&transparent=true` +
  `&crs=EPSG:3857&width=${FIELD_PX}&height=${FIELD_PX}&bbox=${boxAround(p.lat, p.lon, FIELD_KM)}&time=${encodeURIComponent(time)}`;

async function loadEcho(p: LatLon, at: number): Promise<EchoField | null> {
  if (!inMosaic(p)) return null;
  const { times } = await noaaTimesFeed.load(new URLSearchParams({ workspace: "conus", layer: "conus_bref_qcd", minutes: "250" }));
  let time: string | null = null;
  for (const t of times) if (!time || Math.abs(Date.parse(t) - at) < Math.abs(Date.parse(time) - at)) time = t;
  if (!time || Math.abs(Date.parse(time) - at) > 20 * MIN) return null;
  const when = time;
  return cached(`mosaic:${p.lat.toFixed(2)},${p.lon.toFixed(2)}:${when}`, 10 * MIN, async () => {
    const res = await fetch(mosaicUrl(p, when), { cache: "no-store", headers: { "User-Agent": USER_AGENT, Accept: "image/png" }, signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("image/png")) throw new Error(`the mosaic answered ${res.status}`);
    return echoField(new Uint8Array(await res.arrayBuffer()), Date.parse(when));
  });
}

/* ---------- Weather stations ---------- */

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

/** Airport reports from aviationweather.gov: `metar?format=json` rows (temp °C, wgst kt, elev m, wxString "-SN BR", obsTime in s). */
export function parseStations(raw: unknown): Station[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[]).flatMap((m) => {
    const lat = num(m?.lat);
    const lon = num(m?.lon);
    const obs = num(m?.obsTime);
    if (lat == null || lon == null || obs == null) return [];
    const gust = num(m.wgst);
    return [{ lat, lon, at: obs * 1000, elevM: num(m.elev), tempC: num(m.temp), gustMs: gust == null ? null : Math.round((gust / 1.943844) * 10) / 10, wintry: typeof m.wxString === "string" && /SN|SG|PL|FZRA|FZDZ|GS/.test(m.wxString) }];
  });
}

async function loadStations(p: LatLon): Promise<Station[]> {
  const at = { lat: Math.round(p.lat * 5) / 5, lon: Math.round(p.lon * 5) / 5 };
  const dLat = 1;
  const dLon = Math.min(4, 1 / Math.max(0.2, Math.cos((at.lat * Math.PI) / 180)));
  const bbox = [at.lat - dLat, at.lon - dLon, at.lat + dLat, at.lon + dLon].map((v) => v.toFixed(2)).join(",");
  return cached(`stations:${bbox}`, 5 * MIN, async () => {
    try {
      return parseStations(await upstreamJson(`https://aviationweather.gov/api/data/metar?format=json&bbox=${bbox}`, { timeoutMs: WAIT_MS }));
    } catch (err) {
      if (err instanceof SyntaxError) return []; // it answers with nothing at all when there is no station
      throw err;
    }
  });
}

/** Open-Meteo's answer for one place, hour by hour: the hour nearest to `at`, and the ground's height. Null when it's more than an hour off. */
export function parseSpot(raw: unknown, at: number): NonNullable<Evidence["spot"]> | null {
  const r = raw as { elevation?: unknown; hourly?: { time?: unknown; temperature_2m?: unknown } } | null;
  const times = Array.isArray(r?.hourly?.time) ? (r.hourly.time as unknown[]) : [];
  const temps = Array.isArray(r?.hourly?.temperature_2m) ? (r.hourly.temperature_2m as unknown[]) : [];
  let best: { off: number; tempC: number } | null = null;
  times.forEach((t, i) => {
    const time = num(t);
    const tempC = num(temps[i]);
    if (time == null || tempC == null) return;
    const off = Math.abs(time * 1000 - at);
    if (off <= 60 * MIN && (!best || off < best.off)) best = { off, tempC };
  });
  const found = best as { tempC: number } | null;
  return found && { tempC: found.tempC, elevM: num(r?.elevation) };
}

function loadSpot(p: LatLon, at: number): Promise<Evidence["spot"]> {
  const where = `latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}`;
  return cached(`spot:${where}:${Math.floor(at / (30 * MIN))}`, 30 * MIN, async () =>
    parseSpot(await upstreamJson(`https://api.open-meteo.com/v1/forecast?${where}&hourly=temperature_2m&past_hours=3&forecast_hours=2&timeformat=unixtime`, { timeoutMs: WAIT_MS }), at),
  );
}

/* ---------- Everything else ---------- */

async function loadAlerts(q: Record<string, string>, everywhere: boolean): Promise<Alerts> {
  const answer = await alertsFeed.load(new URLSearchParams(q));
  if (!("alerts" in answer)) return [];
  if (answer.partial || answer.unread || answer.noOutline) throw new Error("Only some of the warnings are known"); // what's missing may never count against a report
  return answer.alerts.map((a) => ({ event: calledEvent(a), geometry: everywhere ? a.geometry : null, from: Date.parse(a.onset ?? a.sent), to: Date.parse(a.ends ?? a.expires) }));
}

export const live: Sources = {
  cells: async () => (await stormCellsFeed.load(new URLSearchParams())).cells,
  warnings: () => loadAlerts({ scope: "national" }, true),
  // One place's answer covers that place, whatever shape it has.
  warningsAt: (p) => loadAlerts({ lat: p.lat.toFixed(3), lon: p.lon.toFixed(3) }, false),
  officials: async () => (await stormReportsFeed.load(new URLSearchParams({ hours: "24" }))).reports,
  echo: loadEcho,
  lightning: (p) => nearestLightningKm(p.lat, p.lon, 50, AbortSignal.timeout(WAIT_MS)),
  stations: loadStations,
  spot: loadSpot,
};

/** What a source says, or `none` when it fails or takes too long: a missing source never counts against a report. */
export async function within<T, N>(load: () => Promise<T>, none: N, ms = WAIT_MS): Promise<T | N> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([load(), new Promise<N>((done) => (timer = setTimeout(() => done(none), ms)))]);
  } catch {
    return none;
  } finally {
    clearTimeout(timer);
  }
}
