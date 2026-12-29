/**
 * NEXRAD Level II (Archive II) decoder for one elevation cut of one moment,
 * after the RDA/RPG ICD (2620002) and Unidata's archive format: a 24-byte
 * volume header, then LDM records (a 4-byte length and a bzip2 stream each)
 * holding Message 31 radials, or (older archive files, once gunzipped) the
 * same messages uncompressed. Volumes from before the 2008 upgrade hold
 * Message 1 radials instead (reflectivity on 1 km gates, velocity and
 * spectrum width on 250 m, no site location). MetPy's Level2File was the
 * reference.
 *
 * Decoding stops as soon as the requested cut is complete, so low tilts cost
 * a fraction of the volume. The cut list comes from the VCP (Message 5) in
 * the first record. `parseLevel2Volume` reads every cut of a moment in one
 * pass instead (the 3D view). Both take a whole file; `level2Reader` takes it
 * a record at a time, so `volume.ts` can stop a download early.
 */
import { bunzip2 } from "./bzip2";
import type { Sweep } from "./sweep";

export type Moment = "REF" | "VEL" | "ZDR" | "RHO" | "PHI" | "SW";

const MS_TO_KT = 1.943844;
const CTM = 12;
const FRAME = 2432;

export interface Level2Cut {
  /** Elevation angle (deg) from the VCP. */
  angle: number;
}

export interface Level2Result {
  site: string;
  /** Volume start, epoch ms. */
  time: number;
  vcp: number | null;
  /** The volume's cuts, in scan order (repeats included, e.g. SAILS 0.5° cuts). */
  cuts: Level2Cut[];
  sweep: Sweep | null;
  /** The cut ran to its end (a volume still arriving in chunks may hold only part of it). */
  complete: boolean;
  /** No more of the cut will come: it ran to its end, or the antenna has gone on to a higher tilt without one. */
  over: boolean;
  /** Records or messages that couldn't be read and were skipped (a damaged file still shows the rest). */
  damaged: number;
}

export interface Level2Options {
  /** Where the radar is, for volumes that don't say (Message 1, before 2008). */
  site?: { lat: number; lon: number; heightM?: number };
}

/** Message 1 moments: which gate set they're on, and raw level → value (value = (level − offset) / scale). */
const MSG1 = {
  REF: { doppler: false, scale: 2, offset: 66 },
  VEL: { doppler: true, scale: 2, offset: 129 },
  SW: { doppler: true, scale: 2, offset: 129 },
} as const;
const BAM = 180 / 32768;

const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

/** The cuts of an uncompressed Message 1 volume, in scan order, from its radials' elevation numbers. */
function legacyCuts(file: Uint8Array): Level2Cut[] {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const cuts: Level2Cut[] = [];
  for (let p = 24; p + CTM + 16 + 18 <= file.length; p += FRAME) {
    if (!dv.getUint16(p + CTM) || dv.getUint8(p + CTM + 3) !== 1) continue;
    const o = p + CTM + 16;
    const n = dv.getUint16(o + 16);
    if (n >= 1 && n <= 40 && !cuts[n - 1]) cuts[n - 1] = { angle: Math.round(dv.getUint16(o + 14) * BAM * 100) / 100 };
  }
  return Array.from(cuts, (c) => c ?? { angle: NaN }).filter((c) => !Number.isNaN(c.angle));
}

interface Radial {
  az: number;
  /** When it was measured, epoch ms. */
  time: number;
  spacing: number;
  gates: number;
  first: number;
  width: number;
  wordBits: number;
  scale: number;
  offset: number;
  /** Nyquist velocity, m/s (0: not given). */
  nyquist: number;
  data: Uint8Array;
}

/** The radar counts days from January 1, 1970 being the first, and milliseconds from midnight. */
const radialTime = (day: number, ms: number) => (day - 1) * 86_400_000 + ms;

/** Sanity limits: past these a header is corrupt, not a radar (super-res has 1832 gates and 720 radials a cut). */
const MAX_GATES = 2048;
const MAX_RADIALS = 1500;

/** One cut's radials as they're read. */
interface CutRadials {
  angle: number;
  radials: Radial[];
  complete: boolean;
}

interface Decoded {
  site: string;
  time: number;
  vcp: number | null;
  cuts: Level2Cut[];
  lat: number;
  lon: number;
  heightM: number;
  /** Elevation number → its radials, in the order the cuts were met. */
  groups: Map<number, CutRadials>;
  over: boolean;
  damaged: number;
}

/**
 * Decode the first cut at `angle` (±0.25°) that carries `moment`. With
 * `angle` null only the cut list is read.
 */
export function parseLevel2(file: Uint8Array, moment: Moment, angle: number | null, opts: Level2Options = {}): Level2Result {
  return oneCut(decodeLevel2(file, moment, angle, opts), moment);
}

function oneCut(d: Decoded, moment: Moment): Level2Result {
  const cut = d.groups.values().next().value as CutRadials | undefined;
  const built = cut && buildSweep(d, cut, moment);
  return { site: d.site, time: d.time, vcp: d.vcp, cuts: d.cuts, sweep: built?.sweep ?? null, complete: cut?.complete ?? false, over: d.over, damaged: d.damaged + (built?.damaged ?? 0) };
}

export interface Level2VolumeResult extends Omit<Level2Result, "sweep" | "complete" | "over"> {
  /** One sweep per elevation angle that carries the moment, lowest first (a repeated angle, like SAILS, keeps its first scan). */
  sweeps: Sweep[];
  /** The volume ran to its end. */
  complete: boolean;
}

/** Every cut of `moment` in the volume, decoded in one pass. */
export function parseLevel2Volume(file: Uint8Array, moment: Moment, opts: Level2Options = {}): Level2VolumeResult {
  return allCuts(decodeLevel2(file, moment, "all", opts), moment);
}

/** Every scan at `angle` (±0.25°), in the order they were made: the lowest tilt is scanned again within a volume (SAILS). */
export function parseLevel2Rescans(file: Uint8Array, moment: Moment, angle: number, opts: Level2Options = {}): Sweep[] {
  const d = decodeLevel2(file, moment, "all", opts);
  return [...d.groups.values()].filter((cut) => cut.complete && Math.abs(cut.angle - angle) <= 0.25).map((cut) => buildSweep(d, cut, moment).sweep);
}

function allCuts(d: Decoded, moment: Moment): Level2VolumeResult {
  const byAngle = new Map<number, Sweep>();
  let damaged = d.damaged;
  for (const cut of d.groups.values()) {
    const built = buildSweep(d, cut, moment);
    damaged += built.damaged;
    const key = Math.round(built.sweep.elevation * 10);
    // The first scan at an angle, unless it was cut well short and a later one wasn't.
    const prev = byAngle.get(key);
    if (!prev || prev.nRadials < built.sweep.nRadials * 0.9) byAngle.set(key, built.sweep);
  }
  const sweeps = [...byAngle.values()].sort((a, b) => a.elevation - b.elevation);
  const last = [...d.groups.values()].at(-1);
  return { site: d.site, time: d.time, vcp: d.vcp, cuts: d.cuts, sweeps, complete: !!last?.complete, damaged };
}

function decodeLevel2(file: Uint8Array, moment: Moment, angle: number | null | "all", opts: Level2Options): Decoded {
  const reader = level2Reader(file, moment, angle, opts);
  // Files from the NCEI archive before about 2016 (gunzipped) hold the messages uncompressed
  // after the volume header; newer ones hold LDM records, each a length and a bzip2 stream.
  if (!isPacked(file)) {
    reader.read(file.subarray(VOLUME_HEADER));
    // Older archives' scan pattern message is empty: the cut list comes from the radials themselves.
    return reader.end(() => legacyCuts(file));
  }
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  for (let pos = VOLUME_HEADER; pos + 4 <= file.length && !reader.done; ) {
    const size = recordSize(dv, pos);
    pos += 4;
    // A record cut short is the end of what's arrived (a download dropped, a volume still coming in).
    if (!size || pos + size > file.length) break;
    const rec = unpackRecord(file.subarray(pos, pos + size));
    if (rec) reader.read(rec);
    else reader.skipDamaged();
    pos += size;
  }
  return reader.end();
}

export const VOLUME_HEADER = 24;
/** LDM records come after the volume header (else plain messages do). Needs the file's first 31 bytes. */
export const isPacked = (file: Uint8Array) => ascii(file, VOLUME_HEADER + 4, 3) === "BZh";
/** The day a volume began, as the radar counts them. Needs the 24-byte header. */
export const volumeDay = (file: Uint8Array) => new DataView(file.buffer, file.byteOffset, VOLUME_HEADER).getUint32(12);
/** The length word in front of a record. */
export const recordSize = (dv: DataView, pos: number) => Math.abs(dv.getInt32(pos));

/** A record's messages; null when it's corrupt (its radials are lost, a wedge of the sweep, not the volume). */
export function unpackRecord(packed: Uint8Array, most?: number): Uint8Array | null {
  try {
    return bunzip2(packed, packed.length * 8, most);
  } catch {
    return null;
  }
}

/**
 * Reads a volume record by record, for one cut (`angle`), every cut ("all"), or only the cut list (null). `start` is
 * the file, or at least its 24-byte header. Feed it records in order until it's `done` or they run out.
 */
function level2Reader(start: Uint8Array, moment: Moment, angle: number | null | "all", opts: Pick<Level2Options, "site">) {
  const all = angle === "all";
  const head = new DataView(start.buffer, start.byteOffset, VOLUME_HEADER);
  // "ARCHIVE2." before about 2000.
  if (ascii(start, 0, 4) !== "AR2V" && ascii(start, 0, 8) !== "ARCHIVE2") throw new Error("Not an Archive II file");
  const day = volumeDay(start);
  const time = radialTime(day, head.getUint32(16));
  const site = ascii(start, 20, 4);

  const cuts: Level2Cut[] = [];
  /** More about each cut from the scan pattern: half-degree radials, and a surveillance scan (no velocity on it). */
  const scans: { fine: boolean; surveillance: boolean }[] = [];
  let vcp: number | null = null;
  let lat = 0;
  let lon = 0;
  let heightM = 0;
  let targetEl = -1;
  let done = false;
  let passed = false;
  let damaged = 0;
  const groups = new Map<number, CutRadials>();
  /** A radial of the moment for cut `elNum`: the first such cut is the target unless every cut is wanted. */
  const accept = (elNum: number, elAngle: number, r: Radial, status: number) => {
    let g = groups.get(elNum);
    if (!g) {
      if (!all && targetEl >= 0) return;
      targetEl = elNum;
      g = { angle: cuts[elNum - 1]?.angle ?? elAngle, radials: [], complete: false };
      groups.set(elNum, g);
    }
    if (g.radials.length >= MAX_RADIALS) return;
    g.radials.push(r);
    // 2 = end of elevation, 4 = end of volume.
    if (status === 2 || status === 4) {
      g.complete = true;
      if (!all) done = true;
    }
  };

  /**
   * A radial of cut `elNum` has come. The scan pattern lists every tilt from the start, so only radials tell where the
   * antenna is. It goes up; only the lowest tilts are scanned again in between.
   */
  const saw = (elNum: number, elAngle: number, status = 0) => {
    if (typeof angle === "number" && (status === 4 || (cuts[elNum - 1]?.angle ?? elAngle) > angle + 0.25)) passed = true;
  };

  const handleMsg31 = (m: Uint8Array, dv: DataView, o: number) => {
    // o = start of the Message 31 data header (after the 16-byte message header).
    const azAngle = dv.getFloat32(o + 12);
    const spacing = dv.getUint8(o + 20) === 1 ? 0.5 : 1;
    const status = dv.getUint8(o + 21);
    const elNum = dv.getUint8(o + 22);
    const elAngle = dv.getFloat32(o + 24);
    const blocks = dv.getUint16(o + 30);
    saw(elNum, elAngle, status);
    if (!all) {
      if (targetEl >= 0 && elNum !== targetEl) {
        if (elNum > targetEl) done = true;
        return;
      }
      if (angle == null) return;
      // Match on the VCP's nominal angle for this cut (radial angles wander while the antenna settles).
      const nominal = cuts[elNum - 1]?.angle ?? elAngle;
      if (Math.abs(nominal - angle) > 0.25) return;
    }
    let found: Radial | null = null;
    let nyquist = 0;
    for (let b = 0; b < blocks; b++) {
      const ptr = dv.getUint32(o + 32 + b * 4);
      if (!ptr) continue;
      const p = o + ptr;
      const type = m[p];
      const name = ascii(m, p + 1, 3).trim();
      if (type === 0x52 && name === "VOL" && !lat) {
        lat = dv.getFloat32(p + 8);
        lon = dv.getFloat32(p + 12);
        heightM = dv.getInt16(p + 16) + dv.getUint16(p + 18);
        vcp ??= dv.getUint16(p + 40);
      } else if (type === 0x52 && name === "RAD") {
        nyquist = dv.getInt16(p + 16) / 100;
      } else if (type === 0x44 && name === moment) {
        const gates = dv.getUint16(p + 8);
        const wordBits = dv.getUint8(p + 19);
        const bytes = (gates * wordBits) / 8;
        // A block that claims more than the message holds (or nonsense sizes) is damage, not data.
        if ((wordBits !== 8 && wordBits !== 16) || !gates || gates > MAX_GATES || p + 28 + bytes > m.length) {
          damaged++;
          continue;
        }
        found = {
          az: azAngle,
          time: radialTime(dv.getUint16(o + 8), dv.getUint32(o + 4)),
          spacing,
          gates,
          first: dv.getUint16(p + 10) / 1000,
          width: dv.getUint16(p + 12) / 1000,
          wordBits,
          scale: dv.getFloat32(p + 20),
          offset: dv.getFloat32(p + 24),
          nyquist: 0,
          data: m.slice(p + 28, p + 28 + bytes),
        };
      }
    }
    if (found) accept(elNum, elAngle, { ...found, nyquist }, status);
  };

  const handleMsg1 = (m: Uint8Array, dv: DataView, o: number) => {
    // o = start of the Message 1 body; offsets to the moments' data count from there.
    const status = dv.getUint16(o + 12);
    const elNum = dv.getUint16(o + 16);
    const elAngle = dv.getUint16(o + 14) * BAM;
    saw(elNum, elAngle, status);
    if (!all && targetEl >= 0 && elNum !== targetEl) {
      if (elNum > targetEl) done = true;
      return;
    }
    if (angle == null) return;
    const def = MSG1[moment as keyof typeof MSG1];
    if (!def) return;
    const nominal = cuts[elNum - 1]?.angle ?? elAngle;
    if (!all && Math.abs(nominal - angle) > 0.25) return;
    const gates = dv.getUint16(o + (def.doppler ? 28 : 26));
    if (!gates) return;
    const ptr = dv.getUint16(o + (moment === "REF" ? 36 : moment === "VEL" ? 38 : 40));
    if (gates > MAX_GATES || o + ptr + gates > m.length) {
      damaged++;
      return;
    }
    // Velocity resolution: 2 = 0.5 m/s steps, 4 = 1 m/s.
    const fine = moment !== "VEL" || dv.getUint16(o + 42) !== 4;
    vcp ||= dv.getUint16(o + 44) || null;
    const radial: Radial = {
      az: dv.getUint16(o + 8) * BAM,
      time: radialTime(dv.getUint16(o + 4), dv.getUint32(o)),
      spacing: 1,
      gates,
      first: dv.getInt16(o + (def.doppler ? 20 : 18)) / 1000,
      width: dv.getUint16(o + (def.doppler ? 24 : 22)) / 1000,
      wordBits: 8,
      scale: fine ? def.scale : 1,
      offset: def.offset,
      nyquist: dv.getUint16(o + 60) / 100,
      data: m.slice(o + ptr, o + ptr + gates),
    };
    accept(elNum, elAngle, radial, status);
  };

  const handleMsg5 = (dv: DataView, o: number) => {
    const n = dv.getUint16(o + 6);
    // Older archives carry an empty one.
    if (!n) return;
    vcp = dv.getUint16(o + 4);
    for (let i = 0; i < n && i < 40; i++) {
      const raw = dv.getUint16(o + 22 + i * 46);
      cuts.push({ angle: Math.round(((raw * 360) / 65536) * 100) / 100 });
      scans.push({ surveillance: dv.getUint8(o + 25 + i * 46) === 1, fine: (dv.getUint8(o + 26 + i * 46) & 1) === 1 });
    }
  };

  /** The messages in one record (or in a whole uncompressed file). */
  const readMessages = (rec: Uint8Array) => {
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    let p = 0;
    while (p + CTM + 16 <= rec.length && !done) {
      const { type, bytes } = messageAt(dv, p, day);
      // One bad message (a pointer past its end, a cut-off radial) loses that message, not the volume.
      try {
        if (type === 31) handleMsg31(rec, dv, p + CTM + 16);
        else if (type === 1) handleMsg1(rec, dv, p + CTM + 16);
        else if (type === 5 && !cuts.length) handleMsg5(dv, p + CTM + 16);
      } catch {
        damaged++;
      }
      p += bytes;
    }
  };

  return {
    /** Nothing more is needed. */
    get done() {
      // The cut list is in the first (metadata) record.
      return done || (angle == null && cuts.length > 0);
    },
    read: readMessages,
    skipDamaged: () => void damaged++,
    /** Each turn of the antenna by the scan pattern: its angle, and in how many records (or real-time chunks) it comes. */
    turns: () => cuts.map((c, i) => ({ angle: c.angle, pieces: scans[i]?.fine ? 6 : 3 })),
    /**
     * Whether a record that holds only these elevation numbers' radials (`elevationsIn`) needn't be read. Radials are
     * matched on the scan pattern's angle for their cut, so this knows without looking at them.
     */
    skip: (elevations: readonly number[]) => {
      if (typeof angle !== "number" || !elevations.every((n) => (targetEl >= 0 ? n < targetEl : cuts[n - 1] !== undefined && Math.abs(cuts[n - 1]!.angle - angle) > 0.25))) return false;
      for (const n of elevations) saw(n, NaN);
      return true;
    },
    /** About how many records there are up to the end of the cut (a guess from the scan pattern, for loading ahead). */
    expected: () => {
      if (all) return Infinity;
      const doppler = moment === "VEL" || moment === "SW";
      const last = angle == null ? -1 : cuts.findIndex((c, i) => Math.abs(c.angle - angle) <= 0.25 && !(doppler && scans[i]?.surveillance));
      return last < 0 ? 0 : 1 + scans.slice(0, last + 1).reduce((n, x) => n + (x.fine ? 6 : 3), 0);
    },
    end: (fallbackCuts?: () => Level2Cut[]): Decoded => {
      if (!cuts.length && fallbackCuts) cuts.push(...fallbackCuts());
      // Message 1 doesn't say where the radar is.
      if (!lat && opts.site) [lat, lon, heightM] = [opts.site.lat, opts.site.lon, opts.site.heightM ?? 0];
      return { site, time, vcp, cuts, lat, lon, heightM, groups, over: done || passed, damaged };
    },
  };
}

/** A reader for one cut. */
export function cutReader(start: Uint8Array, moment: Moment, angle: number | null, opts: Pick<Level2Options, "site"> = {}) {
  const r = level2Reader(start, moment, angle, opts);
  return Object.assign(r, { result: () => oneCut(r.end(), moment) });
}

/** A reader for every cut of a moment. */
export function volumeReader(start: Uint8Array, moment: Moment, opts: Pick<Level2Options, "site"> = {}) {
  const r = level2Reader(start, moment, "all", opts);
  return Object.assign(r, { result: () => allCuts(r.end(), moment) });
}

/**
 * The elevation numbers of a record's radials, each once; null when it holds something else that a reader has to see
 * (the scan pattern, Message 1 radials, the volume's last radial, damage). `day` is the volume's (`volumeDay`).
 */
export function elevationsIn(rec: Uint8Array, day: number): number[] | null {
  const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
  const found = new Set<number>();
  for (let p = 0; p + CTM + 16 <= rec.length; ) {
    const { type, bytes } = messageAt(dv, p, day);
    if (type === 1 || type === 5) return null;
    if (type === 31) {
      if (p + CTM + 16 + 32 > rec.length || dv.getUint8(p + CTM + 16 + 21) === 4) return null;
      found.add(dv.getUint8(p + CTM + 16 + 22));
    }
    p += bytes;
  }
  return [...found];
}

/** Which turn a record's radials belong to (its elevation number) and which way the first and the last of them look; null without any, or when they're of two turns. `day` is the volume's. */
export function wayOf(rec: Uint8Array, day: number): { turn: number; from: number; till: number } | null {
  const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
  let [turn, from, till] = [0, 0, 0];
  for (let p = 0; p + CTM + 16 + 32 <= rec.length; ) {
    const { type, bytes } = messageAt(dv, p, day);
    if (type === 31) {
      const o = p + CTM + 16;
      const here = dv.getUint8(o + 22);
      till = dv.getFloat32(o + 12);
      if (!turn) [turn, from] = [here, till];
      else if (turn !== here) return null;
    }
    p += bytes;
  }
  return turn ? { turn, from, till } : null;
}

/** The message at `p`: its type (0 for an empty frame) and how far it is to the next. `day` is the volume's. */
function messageAt(dv: DataView, p: number, day: number): { type: number; bytes: number } {
  const sizeHw = dv.getUint16(p + CTM);
  if (!sizeHw) return { type: 0, bytes: FRAME };
  const type = dv.getUint8(p + CTM + 3);
  let bytes = FRAME;
  if (sizeHw === 65535) bytes = ((dv.getUint16(p + CTM + 12) << 16) | dv.getUint16(p + CTM + 14)) + CTM;
  else if (type === 31 || type === 29) bytes = CTM + 2 * sizeHw;
  else if (type > LAST_FRAMED) bytes = unknownBytes(dv, p, CTM + 2 * sizeHw, day);
  return { type, bytes: Math.max(CTM + 16, bytes) };
}

/** Types up to this one always come in frames. */
const LAST_FRAMED = 18;

/**
 * How long a message of a type we don't know is. The radars get new ones (the long-term average reflectivity, from
 * February 2027), in frames like the old types or by their `own` length like the radials. Whichever has another message
 * behind it is right. A wrong jump would lose the radials behind it.
 */
function unknownBytes(dv: DataView, p: number, own: number, day: number): number {
  if (headerAt(dv, p + FRAME, day)) return FRAME;
  if (own <= FRAME) return headerAt(dv, p + own, day) ? own : FRAME;
  // More than a frame holds, so it can't be in one, if its size is right: then a message begins behind it, or the record ends there.
  const left = dv.byteLength - p;
  const fits = own <= left;
  if (fits && (own + CTM + 16 > left || headerAt(dv, p + own, day))) return own;
  // Cut off or damaged. On at the next frame that has a message: an old unpacked file has no records to begin afresh.
  let next = 2 * FRAME;
  while (next < left && !headerAt(dv, p + next, day)) next += FRAME;
  return next >= left && fits ? own : next;
}

/** Whether a message seems to begin at `p`. Those at a volume's start can be from days or months before it. */
function headerAt(dv: DataView, p: number, day: number): boolean {
  if (p + CTM + 16 > dv.byteLength) return false;
  const o = p + CTM;
  const [size, type, on, segments, segment] = [dv.getUint16(o), dv.getUint8(o + 3), dv.getUint16(o + 6), dv.getUint16(o + 12), dv.getUint16(o + 14)];
  if (size < 8 || !type || on > day + 1 || on < day - 366 || dv.getUint32(o + 8) >= 86_400_000) return false;
  // Instead of its place among the segments, a very long one gives its length there.
  return size === 65535 || (segment >= 1 && segment <= segments);
}

/**
 * Each radial's Nyquist velocity, times `k`. A few radials that don't give theirs have that of the one scanned before (or
 * after) them: one damaged radial shouldn't leave a whole tilt folded. Null when most don't.
 */
function nyquistOf(radials: readonly Radial[], k: number): Float32Array | null {
  const given = radials.filter((r) => r.nyquist > 0);
  if (given.length <= radials.length / 2) return null;
  let last = given[0]!.nyquist;
  return Float32Array.from(radials, (r) => (last = r.nyquist > 0 ? r.nyquist : last) * k);
}

/** One cut's radials as a sweep. One gate geometry and scaling per sweep: a radial that disagrees with the first is damaged. */
function buildSweep(d: Decoded, cut: CutRadials, moment: Moment): { sweep: Sweep; damaged: number } {
  const ref = cut.radials[0]!;
  const radials = cut.radials.filter((r) => r.first === ref.first && r.width === ref.width && r.scale === ref.scale && r.offset === ref.offset && r.wordBits === ref.wordBits);
  const damaged = cut.radials.length - radials.length;
  const nRadials = radials.length;
  const nGates = Math.max(...radials.map((r) => r.gates));
  const wide = ref.wordBits === 16;
  const data = wide ? new Uint16Array(nRadials * nGates) : new Uint8Array(nRadials * nGates);
  const azStart = new Float32Array(nRadials);
  const azWidth = new Float32Array(nRadials);
  const seconds = Float32Array.from(radials, (r) => (r.time - d.time) / 1000);
  radials.forEach((r, i) => {
    azStart[i] = (r.az - r.spacing / 2 + 360) % 360;
    azWidth[i] = r.spacing;
    if (r.wordBits === 16) {
      const dv = new DataView(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      for (let g = 0; g < Math.min(r.gates, r.data.byteLength >> 1); g++) data[i * nGates + g] = dv.getUint16(g * 2);
    } else data.set(r.data.subarray(0, r.gates), i * nGates);
  });
  const levels = wide ? 65536 : 256;
  const table = new Float32Array(levels).fill(NaN);
  const k = moment === "VEL" || moment === "SW" ? MS_TO_KT : 1;
  for (let i = 2; i < levels; i++) table[i] = ((i - ref.offset) / ref.scale) * k;
  // Velocity: each radial's Nyquist velocity, for dealiasing.
  const nyquist = moment === "VEL" ? nyquistOf(radials, k) : null;

  return {
    damaged,
    sweep: {
      lat: d.lat,
      lon: d.lon,
      heightM: d.heightM,
      time: d.time,
      elevation: Math.round(cut.angle * 100) / 100,
      nRadials,
      nGates,
      firstGateKm: ref.first,
      gateKm: ref.width,
      azStart,
      azWidth,
      seconds,
      data,
      table,
      special: [{ level: 1, label: "RF" }],
      ...(nyquist && { nyquist }),
    },
  };
}
