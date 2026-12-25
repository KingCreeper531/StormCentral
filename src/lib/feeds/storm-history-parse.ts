/**
 * The storm history of one place on one day, from three archives the Iowa
 * Environmental Mesonet keeps (pure parsing and summing up; the fetching is in
 * storm-history.ts):
 *
 * - NEXRAD storm attributes: every few minutes each radar's hail detection
 *   algorithm estimates, for each storm cell, the largest hail (MAX_SIZE) and
 *   the probability of severe hail (POSH). Cells whose centre passed within
 *   NEAR_KM of the place give the hail estimate there.
 * - NWS local storm reports within REPORT_RADIUS_MI.
 * - NWS storm-based warnings whose polygon covered the place.
 *
 * The day is the storm day forecasters use: 12:00 UTC to 12:00 UTC the next
 * day (7 AM to 7 AM Central daylight time), so an evening storm isn't split at
 * midnight UTC.
 */
import { haversineKm, type LatLon } from "../geo";
import { iemTime, num } from "./storm-parse";
import type { StormReport } from "./storm-reports";
import { isCameKind, type WarningKey } from "../what-came-key";
import { HAIL_SIZES } from "../warngen/products";
import { trueNow } from "./true-time";

/** A radar-estimated cell this close to the place (km, about 5 miles) counts as passing over it. */
export const NEAR_KM = 8;
/** Storm reports within this many miles. */
export const REPORT_RADIUS_MI = 10;
/** Radars this close (km) are asked: the hail algorithm is meant for cells within about 230 km of the radar. */
export const RADAR_RANGE_KM = 230;
/** The archives this report reads go back this far (storm-based warning polygons began in October 2007). */
export const FIRST_DATE = "2008-01-01";
/** Timeline buckets (minutes). */
export const BUCKET_MIN = 10;

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` → the storm day's window (epoch ms), or null when it isn't a real date in range. */
export function stormDay(date: string | null | undefined, now = trueNow()): { date: string; start: number; end: number } | null {
  const m = date?.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  if (!m) return null;
  const start = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, 12);
  // Date.UTC rolls over (Feb 30 → Mar 2): that isn't the date asked for.
  if (new Date(start).toISOString().slice(0, 10) !== date) return null;
  if (date! < FIRST_DATE || start > now) return null;
  return { date: date!, start, end: start + DAY_MS };
}

/** One radar's estimate for one cell at one scan. */
export interface CellEstimate {
  time: string;
  /** The radar's three-letter id as IEM lists it ("PAH"). */
  radar: string;
  stormId: string;
  lat: number;
  lon: number;
  /** Largest hail, inches (0 when the algorithm found none). */
  maxSize: number;
  /** Probability of severe hail (1 in or larger), %. */
  posh: number | null;
  /** Probability of any hail, %. */
  poh: number | null;
  maxDbz: number | null;
  /** The cell's distance from the radar, km. */
  rangeKm: number | null;
}

/** IEM's storm attribute CSV (VALID, STORM_ID, NEXRAD, ..., POSH, POH, MAX_SIZE, ..., LAT, LON). Junk rows are skipped. */
export function parseStormAttrsCsv(text: string): CellEstimate[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const header = lines[0]?.split(",").map((h) => h.trim().toUpperCase());
  if (!header?.includes("VALID") || !header.includes("LAT")) return [];
  const col = (name: string) => header.indexOf(name);
  const c = {
    valid: col("VALID"),
    id: col("STORM_ID"),
    radar: col("NEXRAD"),
    posh: col("POSH"),
    poh: col("POH"),
    size: col("MAX_SIZE"),
    dbz: col("MAX_DBZ"),
    range: col("RANGE"),
    lat: col("LAT"),
    lon: col("LON"),
  };
  const out: CellEstimate[] = [];
  for (const line of lines.slice(1)) {
    const f = line.split(",");
    const get = (i: number) => (i >= 0 ? f[i]?.trim() : undefined);
    const time = iemTime(get(c.valid));
    const lat = num(get(c.lat));
    const lon = num(get(c.lon));
    if (!time || lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const pct = (v: string | undefined) => {
      const n = num(v);
      return n != null && n >= 0 && n <= 100 ? n : null;
    };
    const size = num(get(c.size));
    const range = num(get(c.range));
    const dbz = num(get(c.dbz));
    out.push({
      time,
      radar: (get(c.radar) ?? "").toUpperCase(),
      stormId: get(c.id) ?? "",
      lat,
      lon,
      maxSize: size != null && size > 0 && size < 10 ? size : 0,
      posh: pct(get(c.posh)),
      poh: pct(get(c.poh)),
      maxDbz: dbz != null && dbz > 0 && dbz < 90 ? dbz : null,
      rangeKm: range != null && range >= 0 ? range : null,
    });
  }
  return out;
}

/** A storm-based warning whose polygon covered the place. */
export interface PointWarning {
  /** "Severe Thunderstorm Warning". */
  name: string;
  /** VTEC phenomena (SV, TO, FF, ...). */
  phenomena: string;
  issued: string;
  expires: string;
  /** The issuing office ("PAH"). */
  office: string;
  /** The hail (inches), wind (mph) and tornado tags the warning was issued with, when it had them. */
  hailInches: number | null;
  windMph: number | null;
  tornado: string | null;
  /** IEM's page for the warning (text, polygon, verification). */
  url: string | null;
  /** For asking what came of it (what-came.ts); null for kinds that isn't counted for. */
  key: WarningKey | null;
}

/** An emergency by that name, as everywhere (i18n/alert-name): one that began as such has a "catastrophic" damage tag. The archive doesn't say here of one that became so later. */
function named(w: Record<string, unknown>): string {
  if (w.phenomena === "TO" && [w.issue_tornadodamagetag, w.issue_damagetag].includes("CATASTROPHIC")) return "Tornado Emergency";
  if (w.phenomena === "FF" && w.issue_damagetag === "CATASTROPHIC") return "Flash Flood Emergency";
  return typeof w.name === "string" && w.name ? w.name : `${w.phenomena} Warning`;
}

/** IEM's sbw_by_point JSON → the warnings in effect at some point of [start, end), earliest first. */
export function parsePointWarnings(raw: unknown, start: number, end: number): PointWarning[] {
  const list = (raw as { sbws?: unknown })?.sbws;
  if (!Array.isArray(list)) return [];
  const out: PointWarning[] = [];
  const seen = new Set<string>();
  for (const w of list as Record<string, unknown>[]) {
    if (!w || typeof w !== "object" || w.significance !== "W") continue;
    const issued = iemTime(w.issue);
    const expires = iemTime(w.expire);
    if (!issued || !expires || Date.parse(issued) >= end || Date.parse(expires) <= start) continue;
    const key = `${w.wfo}-${w.phenomena}-${w.eventid}-${issued.slice(0, 4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [wfo, kind, number] = [String(w.wfo ?? ""), w.phenomena, num(w.eventid)];
    const path = typeof w.url === "string" && w.url.startsWith("/") ? w.url : null;
    const hail = num(w.issue_hailtag);
    const wind = num(w.issue_windtag);
    out.push({
      name: named(w),
      phenomena: String(w.phenomena ?? ""),
      issued,
      expires,
      office: String(w.wfo ?? ""),
      hailInches: hail != null && hail > 0 ? hail : null,
      windMph: wind != null && wind > 0 ? wind : null,
      tornado: typeof w.issue_tornadotag === "string" && w.issue_tornadotag ? w.issue_tornadotag : null,
      url: path ? `https://mesonet.agron.iastate.edu${path}` : null,
      key: isCameKind(kind) && number != null && /^[A-Z]{3}$/.test(wfo) ? { wfo, kind, number, year: Number(issued.slice(0, 4)) } : null,
    });
  }
  return out.sort((a, b) => a.issued.localeCompare(b.issued));
}

/** The radar's best estimate of the hail at the place. */
export interface HailEstimate {
  inches: number;
  /** Probability of severe hail, %, at that scan. */
  posh: number | null;
  time: string;
  radar: string;
  /** How far the cell's centre was from the place, km. */
  distanceKm: number;
}

export interface StormHistory {
  place: LatLon;
  /** The storm day asked for, and its window (ISO). */
  date: string;
  start: string;
  end: string;
  /** The largest hail the radars estimated in cells that passed within NEAR_KM, or null when none did. */
  hail: HailEstimate | null;
  /** The largest hail estimate per BUCKET_MIN minutes, for the timeline (only buckets with a nearby cell). */
  timeline: { time: string; inches: number; posh: number | null }[];
  /** How many radar scans saw a cell near the place. */
  scansNearby: number;
  /** The moment to show on the radar: the peak hail estimate, else the biggest nearby report, else the first warning. */
  peak: string | null;
  /** Local storm reports within REPORT_RADIUS_MI, with their distance from the place; earliest first. */
  reports: (StormReport & { distanceMi: number })[];
  /** The largest hail reported within REPORT_RADIUS_MI. */
  largestHailReport: (StormReport & { distanceMi: number }) | null;
  warnings: PointWarning[];
  /** The radars whose estimates were read. */
  radars: string[];
  /** The place's IANA time zone, when it could be looked up (else the reader's own). */
  timeZone: string | null;
  /** Parts that couldn't be read this time ("radar", "reports", "warnings"); the rest still show. */
  missing: string[];
}

const KM_PER_MI = 1.609344;

/** Puts the three archives together for the report. */
export function summarize(input: {
  place: LatLon;
  day: { date: string; start: number; end: number };
  cells: CellEstimate[] | null;
  reports: StormReport[] | null;
  warnings: PointWarning[] | null;
  radars: string[];
  timeZone?: string | null;
}): StormHistory {
  const { place, day } = input;
  const inDay = (iso: string) => {
    const t = Date.parse(iso);
    return t >= day.start && t < day.end;
  };

  // Cells near the place, from radars close enough for the hail algorithm to be meaningful.
  const near = (input.cells ?? [])
    .filter((c) => inDay(c.time) && (c.rangeKm == null || c.rangeKm <= RADAR_RANGE_KM))
    .map((c) => ({ ...c, distanceKm: haversineKm(place, c) }))
    .filter((c) => c.distanceKm <= NEAR_KM);

  let hail: HailEstimate | null = null;
  for (const c of near) {
    if (c.maxSize <= 0) continue;
    // Bigger wins; on a tie, the higher POSH, then the closer cell.
    const better = !hail || c.maxSize > hail.inches || (c.maxSize === hail.inches && ((c.posh ?? 0) > (hail.posh ?? 0) || ((c.posh ?? 0) === (hail.posh ?? 0) && c.distanceKm < hail.distanceKm)));
    if (better)
      hail = {
        inches: c.maxSize,
        posh: c.posh,
        time: c.time,
        radar: c.radar,
        distanceKm: Math.round(c.distanceKm * 10) / 10,
      };
  }

  const buckets = new Map<number, { inches: number; posh: number | null }>();
  const bucketMs = BUCKET_MIN * 60_000;
  for (const c of near) {
    const b = Math.floor(Date.parse(c.time) / bucketMs) * bucketMs;
    const cur = buckets.get(b);
    if (!cur || c.maxSize > cur.inches || (c.maxSize === cur.inches && (c.posh ?? 0) > (cur.posh ?? 0))) buckets.set(b, { inches: c.maxSize, posh: c.posh });
  }
  const timeline = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: new Date(t).toISOString(), ...v }));

  const reports = (input.reports ?? [])
    .filter((r) => inDay(r.time))
    .map((r) => ({
      ...r,
      distanceMi: Math.round((haversineKm(place, r) / KM_PER_MI) * 10) / 10,
    }))
    .filter((r) => r.distanceMi <= REPORT_RADIUS_MI)
    .sort((a, b) => a.time.localeCompare(b.time) || a.distanceMi - b.distanceMi);

  let largestHailReport: StormHistory["largestHailReport"] = null;
  for (const r of reports) {
    if (r.kind !== "hail" || r.magnitude == null) continue;
    if (!largestHailReport || r.magnitude > largestHailReport.magnitude! || (r.magnitude === largestHailReport.magnitude && r.distanceMi < largestHailReport.distanceMi)) largestHailReport = r;
  }

  const warnings = input.warnings ?? [];
  const biggestReport = largestHailReport ?? reports.find((r) => r.kind === "tornado") ?? reports[0] ?? null;
  const peak = hail?.time ?? biggestReport?.time ?? warnings[0]?.issued ?? null;

  const missing = [input.cells == null && "radar", input.reports == null && "reports", input.warnings == null && "warnings"].filter((x): x is string => !!x);

  return {
    place,
    date: day.date,
    start: new Date(day.start).toISOString(),
    end: new Date(day.end).toISOString(),
    hail,
    timeline,
    scansNearby: near.length,
    peak,
    reports,
    largestHailReport,
    warnings,
    radars: input.radars,
    timeZone: input.timeZone ?? null,
    missing,
  };
}

/**
 * A still radar picture of the place at `time` (IEM's RadMap: the national base reflectivity mosaic, with
 * county lines and the warnings in effect), about 110 km across, centred on the place.
 */
export function radarImageUrl(place: LatLon, time: string, width = 800, height = 600): string {
  const t = new Date(Math.floor(Date.parse(time) / 300_000) * 300_000);
  const ts = t.toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const halfLat = 0.5;
  const halfLon = (halfLat * (width / height)) / Math.cos((place.lat * Math.PI) / 180);
  const r = (v: number) => v.toFixed(4);
  const bbox = [place.lon - halfLon, place.lat - halfLat, place.lon + halfLon, place.lat + halfLat].map(r).join(",");
  return `https://mesonet.agron.iastate.edu/GIS/radmap.php?width=${width}&height=${height}&bbox=${bbox}&ts=${ts}&layers[]=nexrad&layers[]=uscounties&layers[]=sbw`;
}

/** The NWS name of the hail size at or just under `inches` ("golf ball size"). */
export function hailSizeName(inches: number): string | null {
  return HAIL_SIZES.filter((h) => h.inches <= inches + 1e-9).at(-1)?.name ?? null;
}

/** The timeline's buckets from the first to the last, with the quiet ones in between (so time reads evenly). */
export function timelineSlots(timeline: StormHistory["timeline"], bucketMin = BUCKET_MIN): { time: string; inches: number | null }[] {
  if (!timeline.length) return [];
  const step = bucketMin * 60_000;
  const by = new Map(timeline.map((b) => [Date.parse(b.time), b.inches]));
  const first = Date.parse(timeline[0]!.time);
  const last = Date.parse(timeline.at(-1)!.time);
  const out: { time: string; inches: number | null }[] = [];
  for (let t = first; t <= last && out.length < 145; t += step) out.push({ time: new Date(t).toISOString(), inches: by.get(t) ?? null });
  return out;
}
