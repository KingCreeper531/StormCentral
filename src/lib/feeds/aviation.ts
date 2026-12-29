import {
  AIRPORT_ID,
  AVIATION_TILE_DEG,
  parseTileBox,
  tilesIn,
  type AdvisoryHazard,
  type AdvisoryKind,
  type AirportResponse,
  type AirportRow,
  type AviationAdvisoriesResponse,
  type AviationAdvisory,
  type AviationMetarsResponse,
} from "../aviation";
import { decodeMetar, FLIGHT_CATEGORIES, type FlightCategory } from "../aviation/decode";
import { AHEAD_MS, fallingIn, NOW_KM, skyIn, stationOf, townOf, type AirportNow, type AirportsNowResponse } from "../aviation/now";
import { haversineKm } from "../geo";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";
import { trueNow } from "./true-time";

/**
 * Aviation weather from aviationweather.gov's Data API (NOAA Aviation Weather
 * Center; free, public domain). Its documentation asks for a descriptive
 * User-Agent (upstreamJson sends USER_AGENT), rate-limits requests and points
 * bulk users to its cache files. So:
 *  - what falls at the airports around a place, for Radar's sentence
 *    (lib/aviation/now), comes from the file with every airport's report, asked
 *    for once by our server (./every-airport): the API leaves airports out of a
 *    box, and the bigger the box, the more;
 *  - airports load on the map by 10° tile (lib/aviation): near by from the same
 *    file; for a wide view, where all of them would cover the radar, as the API
 *    thins them out, each tile cached 5 minutes. Only id, position and flight
 *    category go to the map;
 *  - one airport's full METAR (5 min) and TAF (15 min) load when its card opens;
 *  - SIGMETs and G-AIRMETs are one small national set, cached 5 minutes.
 * The Data API answers 204 (no body) when nothing matches: that reads as empty.
 */

const AWC = "https://aviationweather.gov/api/data";
const MIN = 60_000;
/** Reports older than this are left off the map: the station has stopped reporting. */
const STALE_MS = 3 * 3_600_000;
/** A G-AIRMET snapshot stands for the 3 hours until the next one. */
const GAIRMET_STEP_MS = 3 * 3_600_000;

const round3 = (v: number) => Math.round(v * 1e3) / 1e3;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Epoch ms from the API's times: Unix seconds, or an ISO string. */
export function apiTime(v: unknown): number | null {
  const n = num(v);
  if (n != null) return n < 1e12 ? n * 1000 : n;
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}
const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

/** The Data API's JSON, with an empty answer (204) as an empty list. */
async function awcJson(path: string): Promise<unknown> {
  try {
    return (await upstreamJson(`${AWC}/${path}`, { timeoutMs: 20_000 })) ?? [];
  } catch (err) {
    if (err instanceof SyntaxError) return [];
    throw err;
  }
}
const list = (raw: unknown): Record<string, unknown>[] => (Array.isArray(raw) ? raw.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : []);

// ── METARs ───────────────────────────────────────────────────────────────────
/**
 * `metar?format=json` rows: { icaoId, lat, lon, obsTime (Unix s), reportTime,
 * rawOb, fltCat, name, elev, visib, clouds, temp, dewp, wdir, wspd, altim… }.
 * The category is worked out from the report itself (lib/aviation/decode),
 * with the API's own `fltCat` when the report can't be read.
 */
export function parseMetarRows(raw: unknown, nowMs = trueNow()): AirportRow[] {
  const newest = new Map<string, { row: AirportRow; time: number }>();
  for (const m of list(raw)) {
    const id = typeof m.icaoId === "string" ? m.icaoId.trim().toUpperCase() : "";
    const lat = num(m.lat);
    const lon = num(m.lon);
    if (!AIRPORT_ID.test(id) || lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const time = apiTime(m.obsTime) ?? apiTime(m.reportTime);
    if (time == null || nowMs - time > STALE_MS) continue;
    const prev = newest.get(id);
    if (prev && prev.time >= time) continue;
    const decoded = typeof m.rawOb === "string" ? decodeMetar(m.rawOb, time) : null;
    const category = decoded ? decoded.category : categoryOf(m.fltCat);
    newest.set(id, { row: [id, round3(lat), round3(lon), category], time });
  }
  return [...newest.values()].map((v) => v.row);
}

/** A sensor that tells rain from snow, and works: the US's stations say so in their remarks. */
const SENSOR = /\bAO2A?\b/;
const NO_SENSOR = /\bPWINO\b/;

/**
 * Rain or snow out of a clear sky, or from a station that can't measure how far one sees, was wrong 34 times in 100, and
 * one said "light ice pellets" all night. Such a report isn't "nothing falls" either, so the next airport speaks: that
 * one was wrong 16 times (293 places). Never so with freezing rain: 8 of 10 such reports under a "clear" sky were real,
 * four of them at Jackson, Kentucky, in the ice storm of January 25, 2026. Nor with thunder, which stations get from the
 * lightning network.
 */
const CLEAR = /\s(?:CLR|SKC)\b/;
const SEES = /\dSM\b/;
const isDoubtful = (body: string, falls: string) => falls !== "" && !/FZ|TS/.test(falls) && (CLEAR.test(body) || !SEES.test(body));
/** Airports whose height stands in feet in both files (December 28, 2026): Albertville, Alabama would lie at 1,032 m. No height counts as the place's own. */
const IN_FEET = new Set("KBFZ K8D4 KI93 KN66 K98D K4V9 KK61 K9K7 KO61 KXNI KN24 KC24 KU96 KN40 KEOD K0B1 KEOP K8A1 KS31 K15J K16J".split(" "));
/** The Air Force's missile sites in Montana, North Dakota and Wyoming are called Alpha, Juliet or Mike: no town anybody knows. */
const MISSILE_SITE = /^K1[A-Z][MNW]$/;

/** Its air in a report, °C: to a tenth in the remarks ("T00061006") where that fits the whole degrees ("01/M01"), else those. */
export function heatIn(report: string): number | undefined {
  const [, minus, whole] = /\s(M?)(\d\d)\/(?:M?\d\d)?(?=\s|$)/.exec(report) ?? [];
  const degrees = whole ? (minus ? -1 : 1) * Number(whole) || 0 : undefined;
  const [, below, tenths] = /\sRMK\b.*\sT([01])(\d{3})(?:[01]\d{3})?(?=\s|$)/.exec(report) ?? [];
  const exact = tenths ? ((below === "1" ? -1 : 1) * Number(tenths)) / 10 || 0 : undefined;
  return exact != null && (degrees == null || Math.abs(exact - degrees) <= 1) ? exact : degrees;
}

/** So much older is the report before that says whether it goes on: airports report once an hour, and more often when the weather changes. */
const [BEFORE_MS, BEFORE_MOST_MS] = [20 * MIN, 75 * MIN];
/** So long ago rain or snow there still says something about its heat (lib/aviation/heat). */
const WET_MS = 6 * 60 * MIN;
/** What each airport had by its reports of the last hours. */
export type Past = Map<string, { at: number; wet: boolean }[]>;
/** The file of all airports has only the newest of each, so our server remembers those before. */
const seen: Past = new Map();

/** The newest report of each airport whose sensor tells rain from snow, with what falls there. `past`: its reports before, to which these are added. */
export function parseAirportsNow(raw: unknown, nowMs = trueNow(), past: Past = new Map()): AirportNow[] {
  const newest = new Map<string, AirportNow & { doubtful: boolean }>();
  for (const m of list(raw)) {
    const id = typeof m.icaoId === "string" ? m.icaoId.trim().toUpperCase() : "";
    const [lat, lon, at] = [num(m.lat), num(m.lon), apiTime(m.obsTime) ?? apiTime(m.reportTime)];
    if (!AIRPORT_ID.test(id) || lat == null || lon == null || at == null || typeof m.rawOb !== "string") continue;
    if (at > nowMs + AHEAD_MS) continue;
    if (!SENSOR.test(m.rawOb) || NO_SENSOR.test(m.rawOb)) continue;
    // Behind "RMK" the same letters mean other things ("SNB05": when it began).
    const body = m.rawOb.split(/\sRMK\b/)[0]!;
    const falls = body.split(/\s+/).filter((token) => token !== id && fallingIn(token)).join(" ");
    const doubtful = isDoubtful(body, falls);
    if (!doubtful) {
      const before = (past.get(id) ?? []).filter((r) => r.at !== at && nowMs - r.at <= WET_MS);
      past.set(id, [...before, { at, wet: falls !== "" }]);
    }
    if ((newest.get(id)?.at ?? -Infinity) >= at) continue;
    const elevM = IN_FEET.has(id) ? null : num(m.elev);
    const tempC = heatIn(m.rawOb);
    // No airport either, those sites.
    const station = MISSILE_SITE.test(id) ? "" : stationOf(m.name);
    const place = { town: MISSILE_SITE.test(id) ? null : townOf(m.name), ...(station != null && { station }) };
    newest.set(id, { id, ...place, lat: round3(lat), lon: round3(lon), at, falls, ...skyIn(body), ...(elevM != null && { elevM: Math.round(elevM) }), ...(tempC != null && { tempC }), doubtful });
  }
  const goesOn = ({ id, at, falls }: AirportNow) => {
    const before = (past.get(id) ?? []).filter((r) => at - r.at >= BEFORE_MS).sort((a, b) => b.at - a.at)[0];
    return falls !== "" && !!before?.wet && at - before.at <= BEFORE_MOST_MS;
  };
  const wetAt = ({ id, at, falls }: AirportNow) => (falls ? undefined : (past.get(id) ?? []).filter((r) => r.wet && r.at < at).sort((a, b) => b.at - a.at)[0]?.at);
  return [...newest.values()].flatMap(({ doubtful, ...a }) => {
    if (doubtful) return [];
    const last = wetAt(a);
    return [{ ...a, ...(goesOn(a) && { goesOn: true as const }), ...(last != null && { wetAt: last }) }];
  });
}

/** Our server asks the API for all its visitors, so it holds itself back (./every-airport); a phone asks for its own. */
const onServer = async () => (typeof window === "undefined" ? await import("./every-airport") : null);

/** One tile's airports as the Data API picks them: for the map, and what falls there. */
const tile = (lat: number, lon: number) =>
  cached(`aviation:metars:${lat},${lon}`, 5 * MIN, async () => {
    // The Data API's bbox is lat0,lon0,lat1,lon1.
    const ask = async () => {
      const raw = await awcJson(`metar?format=json&bbox=${lat},${lon},${lat + AVIATION_TILE_DEG},${lon + AVIATION_TILE_DEG}`);
      return { rows: parseMetarRows(raw), now: parseAirportsNow(raw) };
    };
    const server = await onServer();
    return server ? server.askForTile(`${lat},${lon}`, ask) : ask();
  });

/** Every airport, on our own server; null in an app without one, and while the file can't be had. */
const everyone = async () => (await onServer())?.everyAirport({ now: (raw) => parseAirportsNow(raw, trueNow(), seen), rows: parseMetarRows }).catch(() => null) ?? null;

/** What falls at every airport, for what runs on our own server; null while that can't be had. */
export const airportsNow = async (): Promise<AirportNow[] | null> => (await everyone())?.now ?? null;

/** A view of so many tiles or fewer shows every airport: from about zoom 6 on. */
const ALL_WITHIN = 4;

const categoryOf = (v: unknown): FlightCategory | null => (FLIGHT_CATEGORIES as readonly unknown[]).includes(v) ? (v as FlightCategory) : null;

export const aviationMetarsFeed: Feed<AviationMetarsResponse> = {
  path: "/api/aviation/metars",
  maxAge: 300,
  async load(sp) {
    const box = parseTileBox(sp.get("bbox"));
    if (!box) throw badParams(`bbox must be west,south,east,north on the ${AVIATION_TILE_DEG}° grid, a few tiles at most`);
    const tiles = tilesIn(box);
    const all = tiles.length <= ALL_WITHIN ? await everyone() : null;
    if (all) return { airports: all.rows().filter(([, lat, lon]) => lon >= box[0] && lat >= box[1] && lon <= box[2] && lat <= box[3]), updated: new Date(trueNow()).toISOString() };
    const results = await Promise.allSettled(tiles.map(([lat, lon]) => tile(lat, lon)));
    const ok = results.filter((r) => r.status === "fulfilled");
    if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
    // An airport on a tile edge comes back from both tiles.
    const airports = new Map<string, AirportRow>();
    for (const r of ok) for (const row of r.value.rows) airports.set(row[0], row);
    return { airports: [...airports.values()], updated: new Date(trueNow()).toISOString() };
  },
};

/** So many airports are given out: the nearest may have an old report, or stand on a mountain. */
const NOW_MOST = 12;
/** What falls at the airports around a place, for Radar's sentence. `lat` and `lon` in tenths of a degree, so that neighbours share the answer. */
export const aviationNowFeed: Feed<AirportsNowResponse> = {
  path: "/api/aviation/now",
  maxAge: 300,
  async load(sp) {
    const at = parseLatLon(sp);
    if (!at) throw badParams("lat/lon required");
    const p = { lat: Math.round(at.lat * 10) / 10, lon: Math.round(at.lon * 10) / 10 };
    const [dLat, dLon] = [NOW_KM / 111, NOW_KM / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)))];
    const box = [p.lat - dLat, p.lon - dLon, p.lat + dLat, p.lon + dLon] as const;
    // Without the file, these few alone: so small a box the API gives whole.
    // Two hours of them, for whether it goes on (`goesOn`).
    const few = async () => parseAirportsNow(await awcJson(`metar?format=json&hours=2&bbox=${box.map((v) => v.toFixed(2)).join(",")}`));
    const corner = (v: number) => Math.floor(v / AVIATION_TILE_DEG) * AVIATION_TILE_DEG;
    const alone = async () => {
      const server = await onServer();
      // Our server asks for so many places a minute. The others get those the API picks for the map: fewer, but better than none.
      return server ? server.askForPlace(`${p.lat},${p.lon}`, few).catch(async () => (await tile(corner(p.lat), corner(p.lon))).now) : few();
    };
    const airports = (await everyone())?.now ?? (await cached(`aviation:now:${p.lat},${p.lon}`, 5 * MIN, alone));
    return {
      airports: airports
        .filter((a) => Math.abs(a.lat - p.lat) <= dLat)
        .map((a) => ({ a, km: haversineKm(p, a) }))
        .filter(({ km }) => km <= NOW_KM)
        .sort((x, y) => x.km - y.km)
        .slice(0, NOW_MOST)
        .map(({ a }) => a),
    };
  },
};

// ── One airport ──────────────────────────────────────────────────────────────
/** `taf?format=json` rows: { icaoId, issueTime, validTimeFrom, validTimeTo, rawTAF, name, lat, lon, elev, fcsts… }. */
export function parseAirport(id: string, metars: unknown, tafs: unknown): AirportResponse {
  const newest = (rows: Record<string, unknown>[], time: (r: Record<string, unknown>) => number | null) =>
    rows.filter((r) => r.icaoId === id).sort((a, b) => (time(b) ?? 0) - (time(a) ?? 0))[0];
  const m = newest(list(metars), (r) => apiTime(r.obsTime) ?? apiTime(r.reportTime));
  const t = newest(list(tafs), (r) => apiTime(r.issueTime));
  const info = m ?? t;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const metarRaw = text(m?.rawOb);
  const tafRaw = text(t?.rawTAF);
  return {
    id,
    name: text(info?.name),
    lat: num(info?.lat),
    lon: num(info?.lon),
    elevM: num(info?.elev),
    metar: metarRaw ? { raw: metarRaw, time: iso(apiTime(m?.obsTime) ?? apiTime(m?.reportTime)) } : null,
    taf: tafRaw ? { raw: tafRaw, issued: iso(apiTime(t?.issueTime)) } : null,
    updated: new Date(trueNow()).toISOString(),
  };
}

/** `id=KOKC`: that airport's latest METAR and TAF, as sent (the card decodes them). */
export const aviationAirportFeed: Feed<AirportResponse> = {
  path: "/api/aviation/airport",
  maxAge: 300,
  async load(sp) {
    const id = sp.get("id")?.trim().toUpperCase() ?? "";
    if (!AIRPORT_ID.test(id)) throw badParams("id must be an airport id such as KOKC");
    const [metars, tafs] = await Promise.allSettled([
      cached(`aviation:metar:${id}`, 5 * MIN, () => awcJson(`metar?format=json&ids=${id}`)),
      cached(`aviation:taf:${id}`, 15 * MIN, () => awcJson(`taf?format=json&ids=${id}`)),
    ]);
    if (metars.status === "rejected" && tafs.status === "rejected") throw metars.reason;
    return parseAirport(id, metars.status === "fulfilled" ? metars.value : [], tafs.status === "fulfilled" ? tafs.value : []);
  },
};

// ── SIGMETs and AIRMETs ──────────────────────────────────────────────────────
/** The API's hazard names (airsigmet: CONVECTIVE, TURB, ICE, IFR, MTN OBSCN, ASH; gairmet: TURB-HI, MT_OBSC, SFC_WND…). */
export function advisoryHazard(raw: unknown): AdvisoryHazard | null {
  const h = typeof raw === "string" ? raw.toUpperCase().replace(/[_-]+/g, " ") : "";
  // Freezing-level contours are lines, not areas.
  if (/FZLVL/.test(h)) return null;
  if (/CONVECTIVE|^TS/.test(h)) return "convective";
  if (/TURB/.test(h)) return "turbulence";
  if (/ICE|ICING/.test(h)) return "icing";
  if (/IFR/.test(h)) return "ifr";
  if (/MTN?\s*OBSC/.test(h)) return "mountain";
  if (/ASH|^VA\b/.test(h)) return "ash";
  if (/LLWS/.test(h)) return "llws";
  if (/WND|WIND/.test(h)) return "wind";
  return "other";
}

/** [{ lat, lon }, …] (numbers or strings) → a closed [lon, lat] ring, or null under three distinct points. */
export function advisoryRing(coords: unknown): [number, number][] | null {
  const ring: [number, number][] = [];
  for (const c of Array.isArray(coords) ? (coords as { lat?: unknown; lon?: unknown }[]) : []) {
    const lat = num(c?.lat);
    const lon = num(c?.lon);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const p: [number, number] = [round3(lon), round3(lat)];
    const last = ring[ring.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) ring.push(p);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push([first[0], first[1]]);
  return new Set(ring.map((p) => p.join())).size >= 3 ? ring : null;
}

/** Feet from an altitude: feet already, or hundreds of feet ("180" is FL180); SFC is 0. */
function altitudeFt(v: unknown): number | null {
  if (typeof v === "string" && /^SFC$/i.test(v.trim())) return 0;
  const n = num(v);
  if (n == null) return null;
  return n > 0 && n < 1000 ? n * 100 : n;
}

/**
 * `airsigmet?format=json` (US domestic): { airSigmetType: SIGMET | AIRMET |
 * OUTLOOK, hazard, severity, validTimeFrom, validTimeTo (Unix s), altitudeLow1,
 * altitudeHi1/2 (ft), seriesId, rawAirSigmet, coords: [{ lat, lon }] }.
 * Convective outlooks and expired ones are left out.
 */
export function parseAirSigmets(raw: unknown, nowMs = trueNow()): AviationAdvisory[] {
  const out: AviationAdvisory[] = [];
  for (const [i, a] of list(raw).entries()) {
    const type = typeof a.airSigmetType === "string" ? a.airSigmetType.toUpperCase() : "";
    if (type !== "SIGMET" && type !== "AIRMET") continue;
    const hazard = advisoryHazard(a.hazard);
    const ring = advisoryRing(a.coords);
    const from = apiTime(a.validTimeFrom);
    const to = apiTime(a.validTimeTo);
    if (!hazard || !ring || from == null || to == null || to <= nowMs) continue;
    const kind: AdvisoryKind = type === "AIRMET" ? "airmet" : hazard === "convective" ? "convective" : "sigmet";
    const tops = [altitudeFt(a.altitudeHi1), altitudeFt(a.altitudeHi2)].filter((v): v is number => v != null);
    const series = typeof a.seriesId === "string" && a.seriesId.trim() ? a.seriesId.trim() : String(i);
    out.push({
      id: `${kind}:${series}:${from / 1000}:${i}`,
      kind,
      hazard,
      from: iso(from)!,
      to: iso(to)!,
      baseFt: altitudeFt(a.altitudeLow1),
      topFt: tops.length ? Math.max(...tops) : null,
      text: typeof a.rawAirSigmet === "string" ? a.rawAirSigmet.trim() : "",
      ring,
    });
  }
  return out;
}

/**
 * `gairmet?format=json`: snapshots every 3 hours, { tag, forecastHour,
 * validTime, product (SIERRA, TANGO, ZULU), hazard, geometryType, dueTo,
 * severity, base, top, coords }. Only the snapshot nearest now is kept
 * (one per product), and only areas (freezing levels are contour lines).
 */
export function parseGairmets(raw: unknown, nowMs = trueNow()): AviationAdvisory[] {
  const rows = list(raw).filter((g) => (typeof g.geometryType !== "string" || g.geometryType.toUpperCase() === "AREA") && apiTime(g.validTime) != null);
  // Each product's snapshot closest to now.
  const nearest = new Map<string, number>();
  for (const g of rows) {
    const product = String(g.product ?? "");
    const t = apiTime(g.validTime)!;
    const best = nearest.get(product);
    if (best == null || Math.abs(t - nowMs) < Math.abs(best - nowMs)) nearest.set(product, t);
  }
  const out: AviationAdvisory[] = [];
  for (const [i, g] of rows.entries()) {
    const product = String(g.product ?? "");
    const at = apiTime(g.validTime)!;
    if (at !== nearest.get(product)) continue;
    const hazard = advisoryHazard(g.hazard);
    const ring = advisoryRing(g.coords);
    if (!hazard || !ring) continue;
    const dueTo = typeof g.dueTo === "string" ? g.dueTo.trim() : typeof g.due_to === "string" ? g.due_to.trim() : "";
    const name = [product, typeof g.hazard === "string" ? g.hazard : "", typeof g.severity === "string" ? g.severity : ""].filter(Boolean).join(" ");
    out.push({
      id: `gairmet:${product}:${typeof g.tag === "string" ? g.tag : i}:${at / 1000}:${i}`,
      kind: "gairmet",
      hazard,
      from: iso(at)!,
      to: iso(at + GAIRMET_STEP_MS)!,
      baseFt: altitudeFt(g.base),
      topFt: altitudeFt(g.top),
      text: dueTo ? `${name}: ${dueTo}` : name,
      ring,
    });
  }
  return out;
}

const GAIRMET_PRODUCTS = ["sierra", "tango", "zulu"] as const;

/** SIGMETs, convective SIGMETs and AIRMETs over the US, with the current G-AIRMET snapshot. */
export const aviationAdvisoriesFeed: Feed<AviationAdvisoriesResponse> = {
  path: "/api/aviation/advisories",
  maxAge: 300,
  async load() {
    const [sigmets, gairmets] = await Promise.allSettled([
      cached("aviation:airsigmet", 5 * MIN, async () => awcJson("airsigmet?format=json")),
      cached("aviation:gairmet", 5 * MIN, async () => (await Promise.all(GAIRMET_PRODUCTS.map((p) => awcJson(`gairmet?format=json&type=${p}`).then(list)))).flat()),
    ]);
    if (sigmets.status === "rejected" && gairmets.status === "rejected") throw sigmets.reason;
    const now = trueNow();
    const unavailable: AviationAdvisoriesResponse["unavailable"] = [];
    const advisories: AviationAdvisory[] = [];
    if (sigmets.status === "fulfilled") advisories.push(...parseAirSigmets(sigmets.value, now));
    else unavailable.push("sigmets");
    if (gairmets.status === "fulfilled") advisories.push(...parseGairmets(gairmets.value, now));
    else unavailable.push("gairmets");
    return { advisories, unavailable, updated: new Date(now).toISOString() };
  },
};
