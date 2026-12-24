/**
 * Our own radar map of the whole country: what its process on the server (mosaic/) writes and the app reads.
 *
 * It isn't made of pictures. For every radar there are its lowest scans of the last two hours, cleaned of birds and
 * ground clutter and cut to the radar's own area: where its beam is the lowest of all radars that are working, at most
 * 200 km out. Side by side they cover the country; the device joins and draws them.
 *
 *  - `latest.json` (`JoinedList`) names them. `time` is when the radars were last heard from, so a list that got old
 *    says so itself.
 *  - `JKL/1766520611000-2882343476.bin` is one of them (`Piece`), gzipped, also as it comes from the app's address: unpack
 *    it (`gunzipIfNeeded`, lib/pro/nexrad/gzip.ts) and then `readPiece` it. A name never comes back with something else in
 *    it, so it may be kept for as long as anyone likes.
 *
 * How to draw it for one moment T:
 *  - Of each radar the newest scan at or before T, unless that is older than the radar's own limit (`maxAge`).
 *  - At a place inside its border (`ends` less OVERLAP_KM), look where the echo there was when the radar scanned: `motion`
 *    times (T - `time`) back. The border itself stays where it is. Neighbours scan minutes apart, and without this a
 *    storm shows twice at their border, or is cut. That's what the overlap is for.
 *  - NOTHING means the radar looked and there is no weather: nothing is drawn, also not NOAA's map, whose storms are
 *    where they were at another minute. NOAA's map shows where it says HIDDEN, and where no radar has a piece.
 *  - The time to show is the scan's own.
 */

/**
 * For its first weeks the map is made and scored on the server (mosaic/score.ts), but nobody gets to see it: its switch
 * isn't there, and a setting saved before counts for nothing.
 */
export const OWN_MAP_HIDDEN = true;

/** The layer above NOAA's radar pictures: whoever adds more of those puts them under it. */
export const JOINED_LAYER = "joined-radar";

export interface JoinedRadar {
  /** Each scan's start (epoch ms) and the number of its area, oldest first. The two make the file's name. */
  scans: [time: number, area: number][];
  /**
   * "no classes": the newest scan came without what the radar takes each echo for (rain, hail, birds), so only echoes
   * of tall storms are in it, and the others are HIDDEN. "off": nothing new for longer than it ever takes; its neighbours
   * have taken over.
   */
  state: "ok" | "no classes" | "off";
  /** How old (ms) a scan of a slow radar may get before it's not drawn any more. Absent: PIECE_MAX_AGE_MS. */
  slow?: number;
  /** Its scans are cleaned with the tables of what mountains hide (mosaic/tables.ts), and higher beams look past them. */
  mountains?: boolean;
  lat: number;
  lon: number;
  /** Absent for the weather service's radars. Anything else came later: leave out what you don't know. */
  kind?: string;
}

export interface JoinedList {
  time: number;
  radars: Record<string, JoinedRadar>;
}

/** A radar's name in the list and in addresses. The weather service's have three letters, without the K. */
export const JOINED_SITE = /^[A-Z][A-Z0-9]{2,7}$/;
/** A piece's file name. Nothing else is ever opened (no dots or slashes that could lead out of the folder). */
export const JOINED_FILE = /^(\d{13})-(\d{1,10})\.bin$/;
export const pieceName = (time: number, area: number) => `${time}-${area}.bin`;

/** Further out than this the lowest beam is 4 km up and misses too much: NOAA's map is the better one there. */
export const SEES_KM = 200;
/** How far a piece goes past its own border, km: as far as a storm at 25 m/s gets in 10 minutes. */
export const OVERLAP_KM = 15;
/** A scan older than this isn't drawn. In clear weather some radars take longer than that for the next one, and they'd come
 * and go with every scan: those have their own limit in the list, SLOWEST_MS at most. */
export const PIECE_MAX_AGE_MS = 12 * 60_000;
export const SLOWEST_MS = 25 * 60_000;
export const maxAge = (radar: Pick<JoinedRadar, "slow">) => Math.min(SLOWEST_MS, Math.max(PIECE_MAX_AGE_MS, radar.slow || 0));

/** The radar looked, and there's nothing, or a speck that isn't weather. */
export const NOTHING = 0;
/** It can't see here: a mountain is in the way, it's right beside the antenna, its own filter took rain out, or what it
 * sees may be birds. */
export const HIDDEN = 1;
/** All other levels are half a dBZ a step, as in NOAA's own files. Under 0 dBZ isn't kept, and under 5 only what the radar
 * takes for snow, ice or rain. */
export const levelDbz = (level: number) => level / 2 - 33;
export const LOWEST_LEVEL = 66;

export interface Piece {
  /** As in the list. */
  site: string;
  /** Scan start, epoch ms. */
  time: number;
  area: number;
  /** Degrees above the horizon, of the lowest beam in it. */
  elevation: number;
  /** Range to the centre of the first gate and gate spacing, km along the beam. */
  firstGateKm: number;
  gateKm: number;
  /** How the storms in it move, m/s, or null when there are none to tell from. */
  motion: { east: number; north: number } | null;
  nRadials: number;
  nGates: number;
  /** Where each radial starts, tenths of a degree clockwise from north. All are equally wide (360° / nRadials). */
  azimuths: Uint16Array;
  /** How many of each radial's gates are in the area, the overlap included. Past that the piece says nothing. */
  ends: Uint16Array;
  /** Levels, radial by radial (nRadials x nGates). */
  data: Uint8Array;
}

const FORMAT = 1;
const HEADER = 64;
const NAME = 8;

/**
 * Little-endian. Bytes 0 to 3: format, the header's length, what kind of radar it is (0: the weather service's) and how
 * many of its beams are in it (1). Then the name (8 letters at most, filled up with zeros), the area's number (uint32 at
 * 12), the scan's start (float64 at 16), elevation, first gate, gate spacing, motion east and north (float32 each from
 * 24; not numbers when unknown), radials and gates (uint16 at 44 and 46). After the header the azimuths, the ends and
 * the levels.
 *
 * What a later version adds goes behind byte 48 or into a longer header, and older apps go on reading. Only something
 * they'd draw wrong gets another format, and they leave that out.
 */
export function writePiece(p: Piece): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(HEADER + p.nRadials * 4 + p.data.length);
  const dv = new DataView(out.buffer);
  out.set([FORMAT, HEADER, 0, 1]);
  for (let i = 0; i < Math.min(NAME, p.site.length); i++) dv.setUint8(4 + i, p.site.charCodeAt(i));
  dv.setUint32(12, p.area, true);
  dv.setFloat64(16, p.time, true);
  dv.setFloat32(24, p.elevation, true);
  dv.setFloat32(28, p.firstGateKm, true);
  dv.setFloat32(32, p.gateKm, true);
  dv.setFloat32(36, p.motion?.east ?? NaN, true);
  dv.setFloat32(40, p.motion?.north ?? NaN, true);
  dv.setUint16(44, p.nRadials, true);
  dv.setUint16(46, p.nGates, true);
  for (let r = 0; r < p.nRadials; r++) {
    dv.setUint16(HEADER + r * 2, p.azimuths[r]!, true);
    dv.setUint16(HEADER + (p.nRadials + r) * 2, p.ends[r]!, true);
  }
  out.set(p.data, HEADER + p.nRadials * 4);
  return out;
}

/** A piece, unzipped. Throws when it isn't one, or not a whole one. */
export function readPiece(bytes: Uint8Array): Piece {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < HEADER || dv.getUint8(0) !== FORMAT) throw new Error("Not a piece of the joined radar map");
  const header = dv.getUint8(1);
  const nRadials = dv.getUint16(44, true);
  const nGates = dv.getUint16(46, true);
  if (header < 48 || bytes.length !== header + nRadials * 4 + nRadials * nGates) throw new Error("A piece of the joined radar map is cut off");
  const azimuths = new Uint16Array(nRadials);
  const ends = new Uint16Array(nRadials);
  for (let r = 0; r < nRadials; r++) {
    azimuths[r] = dv.getUint16(header + r * 2, true);
    ends[r] = dv.getUint16(header + (nRadials + r) * 2, true);
  }
  const east = dv.getFloat32(36, true);
  const north = dv.getFloat32(40, true);
  return {
    site: String.fromCharCode(...bytes.subarray(4, 4 + NAME).filter((c) => c)),
    time: dv.getFloat64(16, true),
    area: dv.getUint32(12, true),
    elevation: dv.getFloat32(24, true),
    firstGateKm: dv.getFloat32(28, true),
    gateKm: dv.getFloat32(32, true),
    motion: Number.isNaN(east) || Number.isNaN(north) ? null : { east, north },
    nRadials,
    nGates,
    azimuths,
    ends,
    data: bytes.subarray(header + nRadials * 4),
  };
}

/** How old a scan is at `now`, in whole minutes. Null when it comes out as from the future: then the clock is wrong. */
export const ageOf = (time: number, now: number): number | null => (now - time < -30_000 ? null : Math.max(0, Math.round((now - time) / 60_000)));

/** How old the scans are at `now`: the newest's age and the oldest's, or null when there's no telling. */
export function agesOf(times: readonly number[], now: number): { from: number; to: number } | null {
  const from = times.length ? ageOf(Math.max(...times), now) : null;
  return from === null ? null : { from, to: ageOf(Math.min(...times), now)! };
}

/** Echo that was moved by less than this is as good as where the radar saw it: half a mile. */
export const MOVED_KM = 0.8;

/** From this age on a scan may well be wrong about small storms: a third of them grew, shrank or died by then. */
export const OLDER_MS = 6 * 60_000;
