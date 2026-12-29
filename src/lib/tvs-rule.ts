/**
 * Which triangles of a radar-detected rotation (TVS) are drawn smaller and paler, never hidden: those where NOAA's
 * ProbSevere sees nothing at the storm. The rule was fixed before its test and is taken over as it is
 * (tools/tornado-look/tvs-rule-app on the branch tornado-look-test): of 2,301 marks it made 888 lighter, none of them
 * with a tornado near, and none of the 85 right ones was. That is no promise, so its words never say that all is well.
 * Nobody changes a number here because of how it looks on the map: another rule needs a new test first. When NOAA
 * replaces ProbSevere 3.0, every triangle is as large as ever by itself. Whatever is missing or can't be read does the same.
 * Pure, and never throws. Times are milliseconds since 1970 (UTC), distances kilometers.
 */
import type { LatLon } from "./geo";
import type { TvsKind } from "./tvs-shape";

const KM = 111.195; // one degree of latitude
const MIN = 60_000;
/** A storm of ProbSevere counts for a TVS within this distance. */
export const NEAR_KM = 10;
/** An older ProbSevere file isn't used. */
export const FILE_MAX_MS = 10 * MIN;
/** Below it, so at 0%, the triangle is lighter. */
const LEAST_PCT = 1;
/** What was decided first holds this long for the same storm. */
const HOLD_MS = 30 * MIN;
/** Farther from its radar a TVS wasn't tested. */
const RANGE_KM = 150;
/** A radar with a scan within this time counts as working. */
const RADAR_MS = 20 * MIN;
/** The version of ProbSevere it was tested with, as its files call it. */
const PRODUCT = "ProbSevere 3.0";
/** Not tested, only for safety: with a file so long after the scan the triangle stays strong. */
const APART_MS = 20 * MIN;

export interface Motion {
  /** Where it comes from. */
  fromDeg: number;
  speedKt: number;
}
export interface RuleTvs extends LatLon {
  /** The same from scan to scan: radar and storm. */
  id: string;
  kind: TvsKind;
  scan: number;
  radar: string;
  rangeKm: number | null;
  motion: Motion | null;
}
/** The newest scan of a radar in the storm list, storms without a TVS too. `lat`/`lon` of the radar itself. */
export interface RadarScan extends LatLon {
  radar: string;
  scan: number;
}
export interface Around {
  now: number;
  /** Only radars in the 48 states. */
  scans: readonly RadarScan[];
  /** Whether a Tornado Warning is in effect at a place; null when nobody knows. */
  warned: (at: LatLon) => boolean | null;
  /** The newest ProbSevere file there is now, parsed, or null. */
  file: unknown;
  /** The time in its name. */
  fileTime: number | null;
}
export interface Look {
  lighter: boolean;
  why: string;
}
/** What was decided for a storm, and where it was then. */
export interface Held extends LatLon, Look {
  ids: string[];
  motion: Motion | null;
  since: number;
}

const rad = Math.PI / 180;
const flat = (from: LatLon, to: LatLon) => ({ x: (to.lon - from.lon) * KM * Math.cos(from.lat * rad), y: (to.lat - from.lat) * KM });

/** Where a storm is `ms` after its scan. */
export function moved(at: LatLon, motion: Motion | null, ms: number): LatLon {
  const km = ((motion?.speedKt ?? 0) * 0.000514444 * ms) / 1000;
  const to = (motion?.fromDeg ?? 0) * rad;
  return { lat: at.lat - (km * Math.cos(to)) / KM, lon: at.lon - (km * Math.sin(to)) / (KM * Math.cos(at.lat * rad)) };
}

type Ring = readonly (readonly [number, number])[];
/** Kilometers from a place to a ring of [lon, lat]; 0 inside it. */
export function toRing(at: LatLon, ring: Ring): number {
  const p = ring.map(([lon, lat]) => flat(at, { lat, lon }));
  let near = Infinity;
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[j]!;
    const b = p[i]!;
    if (a.y > 0 !== b.y > 0 && 0 < ((b.x - a.x) * (0 - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const k = dx || dy ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy))) : 0;
    near = Math.min(near, Math.hypot(a.x + k * dx, a.y + k * dy));
  }
  return inside ? 0 : near;
}

// Not geo's haversineKm: the rule keeps its own sums, so that a change there can't change it.
const kmApart = (a: LatLon, b: LatLon) => {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
};

interface ProbSevere {
  product: string;
  features: { geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] }; models: { probtor: { PROB: string } } }[];
}
type Storm = ProbSevere["features"][number];
/** The outer ring of a ProbSevere storm: of several parts the one with the most points. */
const outer = (g: Storm["geometry"]): Ring => (g.type === "Polygon" ? g.coordinates[0]! : g.coordinates.map((c) => c[0]!).reduce((a, b) => (b.length > a.length ? b : a)));

/**
 * ProbTor at a place, from the parsed file: the highest of the storms within 10 km, 0 when the file is good and none is
 * near, null when the file can't be used or is from another version.
 */
function probTorAt(raw: unknown, at: LatLon): number | null {
  try {
    const file = raw as ProbSevere;
    if (file.product !== PRODUCT || !file.features.length) return null;
    let best = 0;
    for (const f of file.features) {
      const p = Number.parseFloat(f.models.probtor.PROB);
      if (!Number.isFinite(p)) return null;
      const ring = outer(f.geometry);
      if (p > best && ring.length > 3 && toRing(at, ring) <= NEAR_KM) best = p;
    }
    return best;
  } catch {
    return null;
  }
}

/** Whether one TVS would be lighter, looked at on its own. */
export function look(tvs: RuleTvs, { now, scans, warned, file, fileTime }: Around): Look {
  const strong = (why: string): Look => ({ lighter: false, why });
  if (tvs.kind !== "TVS") return strong("not tested: ETVS");
  if (tvs.rangeKm == null || !(tvs.rangeKm <= RANGE_KM)) return strong("not tested: far from its radar");
  const own = scans.find((s) => s.radar === tvs.radar);
  if (!own) return strong("not tested: outside the 48 states");
  const mine = kmApart(tvs, own);
  if (scans.some((s) => s.radar !== tvs.radar && Math.abs(s.scan - tvs.scan) <= RADAR_MS && kmApart(tvs, s) < mine - 0.5)) return strong("not tested: another radar is nearer");
  const here = warned(moved(tvs, tvs.motion, now - tvs.scan));
  if (here !== false) return strong(here ? "under a tornado warning" : "warnings not known");
  if (!file || fileTime == null || !(now - fileTime <= FILE_MAX_MS) || fileTime > now) return strong("no fresh file");
  if (Math.abs(fileTime - tvs.scan) > APART_MS) return strong("no fresh file");
  const p = probTorAt(file, moved(tvs, tvs.motion, fileTime - tvs.scan));
  if (p == null) return strong("no fresh file");
  return p < LEAST_PCT ? { lighter: true, why: "ProbSevere sees nothing" } : strong(`ProbTor ${p}%`);
}

/**
 * All TVS of the storm list, with what was decided before. A storm keeps its first answer for 30 minutes; it may become
 * strong in that time, never lighter. `held` is what the last call returned as `held`; null when nothing is remembered
 * (just started): then everything stays strong, and what is there now stays so for 30 minutes.
 */
export function decide(list: readonly RuleTvs[], around: Around, held: readonly Held[] | null): { answers: (Look & { id: string })[]; held: Held[] } {
  const { now } = around;
  const kept = (held ?? []).filter((h) => now <= h.since + HOLD_MS).map((h) => ({ ...h, ids: [...h.ids] }));
  const answers = [...list].sort((a, b) => a.scan - b.scan).map((tvs) => {
    const alone = held ? look(tvs, around) : { lighter: false, why: "just started" };
    const at = moved(tvs, tvs.motion, now - tvs.scan);
    const same =
      kept.find((h) => h.ids.includes(tvs.id)) ??
      kept.find((h) => {
        const { x, y } = flat(at, moved(h, h.motion, now - h.since));
        return Math.hypot(x, y) <= NEAR_KM;
      });
    if (!same) {
      kept.push({ ids: [tvs.id], ...at, motion: tvs.motion, since: now, lighter: alone.lighter, why: alone.why });
      return { id: tvs.id, ...alone };
    }
    if (!same.ids.includes(tvs.id)) same.ids.push(tvs.id);
    // Only towards strong: a sign that comes later counts at once, one that goes doesn't.
    if (same.lighter && !alone.lighter) Object.assign(same, alone);
    return { id: tvs.id, lighter: same.lighter, why: same.why };
  });
  return { answers, held: kept };
}
