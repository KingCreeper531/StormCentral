/**
 * Our own radar map on the device: which scans belong to a moment and to what's on screen, and what one place in them
 * says. The rules are the ones at the top of joined.ts; joined-layer.ts draws by them, this reads by them (the value
 * under the pointer), so the two agree.
 */
import { groundRange, polarOf, R_EARTH_KM, slantRange } from "../pro/nexrad/sweep";
import { destination, type BBox, type LatLon } from "../geo";
import { HIDDEN, LOWEST_LEVEL, levelDbz, NOTHING, OVERLAP_KM, PIECE_MAX_AGE_MS, pieceName, SEES_KM, type JoinedList, type Piece } from "./joined";
import { getSite } from "./site-utils";
import { NEXRAD_SITES } from "./sites";

/** From this zoom in there's more in it than in NOAA's map, whose squares are a kilometre wide. */
export const JOINED_ZOOM = 8;
/** Zooming in, the newest scans load from here, so they're in when it takes over. */
export const JOINED_SOON_ZOOM = 7.4;
/**
 * West of here (the Rockies and on) it stays off: mountains hide a quarter of the ground from our lowest beam there,
 * more than the server's table of them knows (mosaic/hidden.ts). NOAA's map is the better one.
 */
export const JOINED_WEST = -105;
/** The server's list is written several times a minute. Older than this, its process has stopped. */
export const LIST_MAX_AGE_MS = 5 * 60_000;
/** Two radars share a border softly, over this many kilometres to each side. */
export const SOFT_KM = 2.5;
/** Echo that was moved by less than this is as good as where the radar saw it: half a mile. */
export const MOVED_KM = 0.8;
/** From this age on a scan may well be wrong about small storms: a third of them grew, shrank or died by then. */
export const OLDER_MS = 6 * 60_000;

const DEG = Math.PI / 180;
const KA = (4 / 3) * R_EARTH_KM;
/** How far the lowest beam (half a degree) has climbed above its radar `km` away, km. */
const climb = (km: number) => (KA * Math.cos(0.5 * DEG)) / Math.cos(0.5 * DEG + km / KA) - KA;

export interface JoinedSite extends LatLon {
  /** Its name in the list. */
  id: string;
  heightKm: number;
  /** Silent for a while: its neighbours have its area now, and what it scanned before is still in the loop. */
  off?: boolean;
}

/** One scan as the list names it. */
export interface JoinedScan {
  site: JoinedSite;
  time: number;
  area: number;
  /** Its name, the same in every list that has it. */
  key: string;
}

const HEIGHT = new Map(NEXRAD_SITES.map(([icao, , , , , m]) => [icao, m / 1000]));

/** The radars of the list that are drawn at all. */
export function drawnSites(list: JoinedList): JoinedSite[] {
  return Object.entries(list.radars).flatMap(([id, r]) => {
    const heightKm = HEIGHT.get(`K${id}`);
    return heightKm === undefined || r.kind || r.lon < JOINED_WEST || !r.scans.length ? [] : [{ id, lat: r.lat, lon: r.lon, heightKm, ...(r.state === "off" && { off: true }) }];
  });
}

const VIEW_COLUMNS = 14;
const VIEW_ROWS = 10;
/** A beam this much higher than the lowest may still be the lowest nearby, between two places looked at. */
const ABOUT_AS_LOW_KM = 0.2;

/** The radars whose own area is in view, the one with the most of it first. */
export function sitesInView(sites: readonly JoinedSite[], view: BBox): JoinedSite[] {
  const cos = Math.cos(((view.north + view.south) / 2) * DEG);
  const near = sites.filter((s) => {
    const dLat = Math.max(view.south - s.lat, s.lat - view.north, 0);
    const dLon = Math.max(view.west - s.lon, s.lon - view.east, 0);
    return Math.hypot(dLat, dLon * cos) * 111.2 < SEES_KM + SOFT_KM;
  });
  const found = new Map<JoinedSite, number>();
  for (let j = 0; j <= VIEW_ROWS; j++) {
    for (let i = 0; i <= VIEW_COLUMNS; i++) {
      const lat = view.south + ((view.north - view.south) * j) / VIEW_ROWS;
      const lon = view.west + ((view.east - view.west) * i) / VIEW_COLUMNS;
      const beams = near.flatMap((site) => {
        const { km } = polarOf(site, lat, lon);
        return km < SEES_KM + SOFT_KM ? [{ site, high: site.heightKm + climb(km) }] : [];
      });
      // A radar that's off counts beside the others, or nobody would have its area.
      for (const some of [beams.filter((b) => !b.site.off), beams]) {
        const lowest = Math.min(...some.map((b) => b.high));
        for (const b of some) if (b.high < lowest + ABOUT_AS_LOW_KM) found.set(b.site, (found.get(b.site) ?? 0) + (b.high === lowest ? 1 : 0.1));
      }
    }
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([s]) => s);
}

/** Of each radar the newest scan at or before `at`, unless that is too old by then. */
export function scansAt(list: JoinedList, sites: readonly JoinedSite[], at: number): JoinedScan[] {
  return sites.flatMap((site) => {
    const scan = list.radars[site.id]?.scans.findLast(([time]) => time <= at);
    return scan && at - scan[0] <= PIECE_MAX_AGE_MS ? [{ site, time: scan[0], area: scan[1], key: `${site.id}/${pieceName(...scan)}` }] : [];
  });
}

/**
 * The moment a frame shows our scans for: its own, but the newest frame of a live loop shows the present second (`now`,
 * by the server's clock). Its storms are moved there from where the radars saw them (movedKm), minutes ago.
 */
export const momentOf = (frame: { time: number }, newest: boolean, now: number): number => (newest ? Math.max(frame.time, now) : frame.time);

/** Where in its range a radar's gate is at a place `km` away on the ground: 0 is the middle of the first. */
const gateAt = (p: Piece, km: number) => (slantRange(km, p.elevation) - p.firstGateKm) / p.gateKm;
const radialAt = (p: Piece, az: number) => ((((az - p.azimuths[0]! / 10) % 360) + 360) % 360) * (p.nRadials / 360);

export interface Border {
  /** Per radial: how far out on the ground the radar's own area goes, km. */
  km: Float32Array;
  /** Per radial: what to multiply the way to the border along the radial with, to get the shortest way. */
  slope: Float32Array;
}

/** A piece's border (its end without the overlap). */
export function borderOf(p: Piece): Border {
  const n = p.nRadials;
  const km = Float32Array.from(p.ends, (end) => (end ? groundRange(p.firstGateKm + (end - 0.5) * p.gateKm, p.elevation) - OVERLAP_KM : -OVERLAP_KM));
  // Over a few degrees, or the border's own small steps would count as slopes.
  const reach = Math.max(1, Math.round(n / 180));
  const slope = km.map((r, i) => {
    const rise = (km[(i + reach) % n]! - km[(i - reach + n) % n]!) / ((2 * reach * 2 * Math.PI) / n);
    return r > 1 ? 1 / Math.hypot(1, rise / r) : 1;
  });
  return { km, slope };
}

/** A scan with what it says, ready to draw or read. */
export interface LoadedScan extends JoinedScan {
  piece: Piece;
  border: Border;
}

/**
 * What a moment shows until its own scans are all in: a radar whose scan isn't there yet keeps the one it showed, if that
 * isn't too old for the moment, instead of leaving a hole for a second.
 */
export function scansToShow(wanted: readonly JoinedScan[], at: number, before: readonly LoadedScan[], loaded: (key: string) => LoadedScan | null): LoadedScan[] {
  return wanted.flatMap((s) => loaded(s.key) ?? before.find((b) => b.site.id === s.site.id && b.time <= at && at - b.time <= PIECE_MAX_AGE_MS) ?? []);
}

/**
 * Which way and how far (km) the echo that is over a place at `at` came since the radar scanned: one arrow for the whole
 * radar. Where it is now is an estimate, and only the picture and the value under the pointer go by it. Rain totals,
 * alerts and anything someone may save or act on never read this map.
 */
export function movedKm(p: Piece, at: number): { east: number; north: number } {
  const km = (at - p.time) / 1_000_000;
  return p.motion ? { east: p.motion.east * km, north: p.motion.north * km } : { east: 0, north: 0 };
}

export interface JoinedReading {
  /** null: the radar looked, and there's nothing. */
  dbz: number | null;
  /** The radar's name, KJKL. */
  radar: string;
  /** When it scanned. */
  time: number;
  /** How far the echo was moved since then, km. */
  moved: number;
}

/**
 * What one scan says at a place at `at`: how far inside the radar's own area that is, and what's there. null: it isn't
 * this scan's place, or it can't tell. `move`: storms are moved there.
 */
export function readScan({ piece: p, border, site }: LoadedScan, at: number, place: LatLon, move = true): { inside: number; reading: JoinedReading } | null {
  const here = polarOf(site, place.lat, place.lon);
  const r = Math.floor(radialAt(p, here.az)) % p.nRadials;
  const inside = (border.km[r]! - here.km) * border.slope[r]!;
  // Half of the soft edge: from there on NOAA's map is the stronger one.
  if (inside < -SOFT_KM / 2) return null;
  const moved = movedKm(p, move ? at : p.time);
  const far = Math.hypot(moved.east, moved.north);
  const from = destination(place, (Math.atan2(-moved.east, -moved.north) / DEG + 360) % 360, far);
  const there = polarOf(site, from.lat, from.lon);
  const q = Math.floor(radialAt(p, there.az)) % p.nRadials;
  const gate = Math.floor(gateAt(p, there.km) + 0.5);
  if (gate < 0 || gate >= p.ends[q]!) return null;
  const level = p.data[q * p.nGates + gate]!;
  if (level === HIDDEN) return null;
  return { inside, reading: { dbz: level === NOTHING || level < LOWEST_LEVEL ? null : levelDbz(level), radar: radarName(site.id), time: p.time, moved: far } };
}

/** What the map shows of our scans at a place at `at`, or null where it shows NOAA's map. */
export function readAt(scans: readonly LoadedScan[], at: number, place: LatLon, move = true): JoinedReading | null {
  let best: ReturnType<typeof readScan> = null;
  for (const scan of scans) {
    const one = readScan(scan, at, place, move);
    if (one && (!best || one.inside > best.inside)) best = one;
  }
  return best?.reading ?? null;
}

/** KJKL for JKL. */
export const radarName = (id: string) => getSite(`K${id}`)?.icao ?? id;

/** How old the scans are at `now`, in whole minutes: the newest's age and the oldest's. */
export function agesOf(times: readonly number[], now: number): { from: number; to: number } | null {
  if (!times.length) return null;
  const min = (t: number) => Math.max(0, Math.round((now - t) / 60_000));
  return { from: min(Math.max(...times)), to: min(Math.min(...times)) };
}
