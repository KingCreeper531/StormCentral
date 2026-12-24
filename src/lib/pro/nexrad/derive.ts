/**
 * Level II products worked out from several moments of a volume, in the
 * decode worker: storm-relative velocity (srv.ts), NROT (nrot.ts) and the
 * debris probability with its signatures (tds.ts). Velocity is always
 * dealiased first for NROT and debris (a fold is a huge false shear); SRV
 * follows the Dealias velocity setting like base velocity. Once the weather
 * service's own velocity of a tilt is there (`bringGuide`), its folds are used
 * for all of them.
 *
 * A volume (volume.ts) downloads only as far as its moments need and unpacks
 * its records once for all of them. The moments stay read while it's among
 * the last two worked on; the products themselves are kept a little longer,
 * so another panel or a new storm motion doesn't decode the volume again. The moments of a split cut come
 * from two scans with their own radials: each is looked up on the debris
 * field's grid (the dual-pol scan) by azimuth and range.
 */
import { guidedSweep, isTorn, unfoldSweep } from "./dealias";
import { guideIsUp, guideUrls, loadGuide } from "./guide";
import { isSlowPattern } from "./slow-patterns";
import type { Moment } from "./level2";
import { nrotField, nrotSweep } from "./nrot";
import { cloneSweep, encodeSweep, gateValues, resample, valuesOn } from "./polar";
import { deriveKey, type CutPart, type CutParts, type DeriveSpec } from "./protocol";
import { stormRelative } from "./srv";
import type { Sweep } from "./sweep";
import { findTds, ptdsField, type TdsArea } from "./tds";
import type { RadarVolume, Site } from "./volume";

/** A debris signature on the shown tilt, and every tilt checked that has one within MATCH_KM of it. */
export interface TdsMark extends Omit<TdsArea, "x" | "y"> {
  /** Elevation angles (°) it appears on, lowest first. */
  tilts: number[];
}

export interface DeriveResult {
  sweep: Sweep | null;
  cuts: number[];
  complete: boolean;
  marks?: TdsMark[];
  /** Why there's no sweep (no such cut, no dual-pol before 2011–13). */
  error?: string;
}

const MS_PER_KT = 1 / 1.943844;
/** Tilts above the shown one also checked for debris. */
const EXTRA_TILTS = 2;
/** A signature on another tilt within this (km, along the ground) is the same one. */
const MATCH_KM = 5;
/** Volumes whose moments stay read. */
const LIVE_VOLUMES = 2;
const MAX_PRODUCTS = 24;

interface Parsed {
  sweep: Sweep | null;
  cuts: number[];
  complete: boolean;
  /** No more of it will come (`Level2Result.over`). */
  over: boolean;
}

type Later<T> = Map<string, Promise<T>>;

interface VolumeCache {
  /** The volume's version these are from. */
  version: number;
  moments: Later<Parsed>;
  /** NROT per tilt, on the velocity grid. */
  nrot: Later<{ grid: Sweep; values: Float32Array } | null>;
  /** Debris field and areas per tilt. */
  tds: Later<{ grid: Sweep; ptds: Float32Array; areas: TdsArea[] } | null>;
}

const caches = new WeakMap<RadarVolume, VolumeCache>();
const live: RadarVolume[] = [];
/** Finished products (cloned when sent): volume → key → result. */
const products = new Map<string, Map<string, DeriveResult>>();

function cacheOf(volume: RadarVolume): VolumeCache {
  let c = caches.get(volume);
  if (!c || c.version !== volume.version) caches.set(volume, (c = { version: volume.version, moments: new Map(), nrot: new Map(), tds: new Map() }));
  const at = live.indexOf(volume);
  if (at >= 0) live.splice(at, 1);
  live.push(volume);
  // Older volumes let go of their moments (their finished products stay below).
  while (live.length > LIVE_VOLUMES) caches.delete(live.shift()!);
  return c;
}

/** Works something out once, also for those who ask while it's being worked out. A failure isn't kept. */
function once<T>(map: Later<T>, key: string, make: () => Promise<T>): Promise<T> {
  let p = map.get(key);
  if (!p) {
    map.set(key, (p = make()));
    p.catch(() => map.delete(key));
  }
  return p;
}

const moment = (volume: RadarVolume, c: VolumeCache, m: Moment, angle: number, site: Site): Promise<Parsed> =>
  once(c.moments, `${m}|${angle}`, async () => {
    const r = await volume.tilt(m, angle, site);
    return { sweep: r.sweep, cuts: r.cuts.map((x) => x.angle), complete: r.complete, over: r.over };
  });

/** How long unfolding it here took (ms). */
const took = new WeakMap<Sweep, number>();
/** Longer than this it takes only on a slow computer (60 to 160 ms on a fast one). */
const QUICK = 400;

/** The velocity as it's unfolded here. */
const ownVelocity = (volume: RadarVolume, c: VolumeCache, angle: number, site: Site) =>
  once(c.moments, `VEL|${angle}|own`, async () => {
    const raw = await moment(volume, c, "VEL", angle, site);
    if (!raw.sweep) return raw;
    const from = performance.now();
    const sweep = unfoldSweep(raw.sweep);
    took.set(sweep, performance.now() - from);
    return { ...raw, sweep };
  });

/** The unfolded velocity, with the weather service's folds once they're there. */
const velocity = (volume: RadarVolume, c: VolumeCache, angle: number, site: Site) =>
  once(c.moments, `VEL|${angle}|unfolded${guided(volume, angle)}`, async () => {
    const own = await ownVelocity(volume, c, angle, site);
    const guide = guides.get(volume)?.get(angle);
    const raw = guide && (await moment(volume, c, "VEL", angle, site)).sweep;
    if (!raw || !own.sweep) return own;
    const done = led.get(raw);
    return { ...own, sweep: (done?.own === own.sweep ? done.better : guidedSweep(raw, own.sweep, guide)) ?? own.sweep };
  });

// ── The weather service's velocity as a guide (guide.ts) ────────────────────

/** Per volume and tilt: its velocity, or null when there's none or it doesn't change anything. */
const guides = new WeakMap<RadarVolume, Map<number, Sweep | null>>();
/** What came out with it, by the velocity as the radar gave it: `bringGuide` needs it first, and then whoever shows it. */
const led = new WeakMap<Sweep, { own: Sweep; better: Sweep }>();
/** The tilts that had one of the same scan, whether it changed anything or not. */
const compared = new WeakMap<RadarVolume, Set<number>>();
export const guideCompared = (volume: RadarVolume, angle: number) => !!compared.get(volume)?.has(angle);
const coming = new WeakMap<RadarVolume, Later<boolean>>();
/** Part of the keys of what's made with one. */
const guided = (volume: RadarVolume, angle: number) => (guides.get(volume)?.get(angle) ? "|guided" : "");
/** The same for what's made from several tilts. */
const guidedTilts = (volume: RadarVolume) => [...(guides.get(volume) ?? [])].flatMap(([angle, guide]) => (guide ? [`|guided${angle}`] : [])).sort().join("");

/** Whether a picture of this tilt may still change when its guide comes. `sweep`: the picture, or null when its scan isn't over. */
export const guideComes = (volume: RadarVolume, url: string, angle: number, sweep: Pick<Sweep, "time" | "elevation"> | null) =>
  !!sweep && !guides.get(volume)?.has(angle) && guideUrls(url, sweep).length > 0;

/** Known from the volume's first record: the tilt, when it's a slow scan (one tilt alone often can't tell its folds) and the guide should be up already. */
export async function guideDecides(volume: RadarVolume, url: string, angle: number): Promise<Pick<Sweep, "time" | "elevation"> | null> {
  const { vcp, time } = await volume.tilt("VEL", null);
  const tilt = { time, elevation: angle };
  return isSlowPattern(vcp) && guideIsUp(url, tilt) ? tilt : null;
}

/**
 * The same once the tilt is there: its picture is torn, and the guide should be up. Not on a slow computer, where
 * people have waited long enough: there the picture comes first, and then once more.
 */
export async function guideHelps(volume: RadarVolume, url: string, angle: number, site?: Site): Promise<boolean> {
  const { sweep, complete } = await volume.use(() => ownVelocity(volume, cacheOf(volume), angle, site));
  return !!sweep && complete && guideIsUp(url, sweep) && !(took.get(sweep)! > QUICK) && isTorn(sweep);
}

/**
 * Gets the guide for a tilt, once. True when that changes its velocity. When it couldn't be asked for (no signal), this
 * fails, and the next one who needs it asks again. `url`: the volume's address, or its first chunk's. `live`: it's
 * still being scanned, and fails until the tilt is complete. `ahead`: what's known of the tilt already, to ask for the
 * guide while the tilt itself is still on its way.
 */
export function bringGuide(volume: RadarVolume, url: string, angle: number, { site, live = false, ahead, load = loadGuide }: { site?: Site; live?: boolean; ahead?: Pick<Sweep, "time" | "elevation"> | null; load?: typeof loadGuide } = {}): Promise<boolean> {
  let mine = coming.get(volume);
  if (!mine) coming.set(volume, (mine = new Map()));
  return once(mine, `${angle}`, async () => {
    const early = ahead && { urls: `${guideUrls(url, ahead)}`, guide: load(url, ahead) };
    // It may fail before the scan is there and anyone looks at it.
    early?.guide.catch(() => {});
    const raw = await volume.use(() => moment(volume, cacheOf(volume), "VEL", angle, site));
    if (!raw.sweep || (live && !raw.complete)) throw new Error("The scan isn't over");
    const guide = await (early?.urls === `${guideUrls(url, raw.sweep)}` ? early.guide : load(url, raw.sweep));
    const changes =
      !!guide &&
      (await volume.use(async () => {
        const own = (await ownVelocity(volume, cacheOf(volume), angle, site)).sweep!;
        const better = guidedSweep(raw.sweep!, own, guide);
        if (better) {
          led.set(raw.sweep!, { own, better });
          compared.set(volume, (compared.get(volume) ?? new Set<number>()).add(angle));
        }
        return !!better && better !== own;
      }));
    let known = guides.get(volume);
    if (!known) guides.set(volume, (known = new Map()));
    known.set(angle, changes ? guide : null);
    return changes;
  });
}

/** The unfolded velocity of a tilt, the caller's to move to another thread. */
export const unfoldedVelocity = (volume: RadarVolume, angle: number, site?: Site) =>
  volume.use(async () => {
    const p = await velocity(volume, cacheOf(volume), angle, site);
    return { ...p, sweep: p.sweep && cloneSweep(p.sweep) };
  });

const nrotAt = (volume: RadarVolume, c: VolumeCache, angle: number, site: Site) =>
  once(c.nrot, `${angle}${guided(volume, angle)}`, async () => {
    const vel = (await velocity(volume, c, angle, site)).sweep;
    return vel ? { grid: vel, values: nrotField(vel) } : null;
  });

const tdsAt = (volume: RadarVolume, c: VolumeCache, angle: number, site: Site) =>
  once(c.tds, `${angle}${guided(volume, angle)}`, async () => {
    const rho = (await moment(volume, c, "RHO", angle, site)).sweep;
    const zdr = (await moment(volume, c, "ZDR", angle, site)).sweep;
    const ref = (await moment(volume, c, "REF", angle, site)).sweep;
    if (!rho || !zdr || !ref) return null;
    const nrot = await nrotAt(volume, c, angle, site);
    const sw = (await moment(volume, c, "SW", angle, site)).sweep;
    return debris({ ref, rho, zdr, sw, nrot });
  });

/**
 * Whether the debris at a tilt has all it needs. The lowest tilts are scanned twice, rain first and then wind, and
 * without the wind no debris is marked.
 */
const tdsOver = async (volume: RadarVolume, c: VolumeCache, angle: number, site: Site) =>
  (await moment(volume, c, "RHO", angle, site)).over && (await moment(volume, c, "VEL", angle, site)).over;

/**
 * The debris field on the CC scan's gates and its signatures, from one
 * tilt's moments (each on its own scan's grid; velocity's NROT with it).
 */
export function debris(m: { ref: Sweep; rho: Sweep; zdr: Sweep; sw: Sweep | null; nrot: { grid: Sweep; values: Float32Array } | null }): { grid: Sweep; ptds: Float32Array; areas: TdsArea[] } {
  const grid = m.rho;
  const nrot = m.nrot ? resample(m.nrot.values, m.nrot.grid, grid) : null;
  const ptds = ptdsField(valuesOn(m.ref, grid), gateValues(grid), valuesOn(m.zdr, grid), nrot, m.sw && valuesOn(m.sw, grid, MS_PER_KT));
  return { grid, ptds, areas: findTds(grid, ptds, nrot) };
}

/** The volume's distinct cut angles above `angle`, lowest first. */
const higher = (cuts: readonly number[], angle: number, n: number) =>
  [...new Set(cuts.map((a) => Math.round(a * 10) / 10))].filter((a) => a > angle + 0.25).sort((a, b) => a - b).slice(0, n);

async function compute(volume: RadarVolume, angle: number, spec: DeriveSpec, opts: { site?: Site; dealias?: boolean }): Promise<DeriveResult> {
  const c = cacheOf(volume);
  const site = opts.site;
  if (spec.kind === "srv") {
    const p = await (opts.dealias ? velocity(volume, c, angle, site) : moment(volume, c, "VEL", angle, site));
    return { ...p, sweep: p.sweep && stormRelative(p.sweep, spec), error: p.sweep ? undefined : "No such cut in this volume" };
  }
  if (spec.kind === "nrot") {
    const p = await velocity(volume, c, angle, site);
    const rot = await nrotAt(volume, c, angle, site);
    return { cuts: p.cuts, complete: p.complete, sweep: rot && nrotSweep(rot.grid, rot.values), error: rot ? undefined : "No such cut in this volume" };
  }
  const p = await moment(volume, c, "RHO", angle, site);
  const shown = await tdsAt(volume, c, angle, site);
  if (!shown) {
    // Reflectivity but no CC: a volume from before the dual-pol upgrade.
    const legacy = !!(await moment(volume, c, "REF", angle, site)).sweep;
    return { cuts: p.cuts, complete: p.complete, sweep: null, error: legacy ? "This volume has no dual-pol data" : "No such cut in this volume" };
  }
  // The same signatures on the next tilts up: how deep the debris reaches (only worth decoding when there's one).
  const above: { angle: number; areas: readonly TdsArea[] }[] = [];
  let complete = await tdsOver(volume, c, angle, site);
  for (const a of shown.areas.length ? higher(p.cuts, angle, EXTRA_TILTS) : []) {
    above.push({ angle: a, areas: (await tdsAt(volume, c, a, site))?.areas ?? [] });
    complete &&= await tdsOver(volume, c, a, site);
  }
  return { cuts: p.cuts, complete, sweep: encodeSweep(shown.grid, shown.ptds, 0, 100, 1), marks: markTilts(shown.grid.elevation, shown.areas, above) };
}

/** The shown tilt's signatures as marks, each with the tilts (of those checked above it) that have one within MATCH_KM. */
export function markTilts(elevation: number, areas: readonly TdsArea[], above: readonly { angle: number; areas: readonly TdsArea[] }[]): TdsMark[] {
  return areas.map(({ x, y, ...a }): TdsMark => {
    const tilts = [elevation];
    for (const t of above) if (t.areas.some((b) => Math.hypot(b.x - x, b.y - y) <= MATCH_KM)) tilts.push(t.angle);
    return { ...a, tilts };
  });
}

/**
 * A derived product of the cut at `angle` (±0.25°) of a Level II volume
 * (`name` tells it from others for the cache: its address, or its chunks so
 * far). The sweep is the caller's to move to another thread.
 */
export async function deriveLevel2(volume: RadarVolume, name: string, angle: number, spec: DeriveSpec, opts: { site?: Site; dealias?: boolean } = {}): Promise<DeriveResult> {
  // Debris also says on which tilts above there's some.
  const key = `${angle}|${deriveKey(spec)}${opts.dealias ? "|da" : ""}${spec.kind === "tds" ? guidedTilts(volume) : guided(volume, angle)}`;
  let r = products.get(name)?.get(key);
  if (!r) {
    r = await volume.use(() => compute(volume, angle, spec, opts));
    let byKey = products.get(name);
    if (!byKey) products.set(name, (byKey = new Map()));
    byKey.set(key, r);
    // A bounded number of products, oldest volumes first.
    let n = 0;
    for (const m of products.values()) n += m.size;
    for (const [f, m] of products) {
      if (n <= MAX_PRODUCTS || f === name) break;
      n -= m.size;
      products.delete(f);
    }
  }
  return { ...r, sweep: r.sweep && cloneSweep(r.sweep), marks: r.marks?.map((m) => ({ ...m, tilts: [...m.tilts] })) };
}

/**
 * Several parts of the cut at `angle`, for a radar layer. They're the caller's to move to another thread. The lowest
 * tilts are scanned twice, rain first and then wind, so in a volume that's being scanned it's `complete` only when
 * each part is, or won't come anymore.
 */
export function cutParts(volume: RadarVolume, angle: number, parts: readonly CutPart[], site?: Site): Promise<{ cut: CutParts | null; cuts: number[]; complete: boolean }> {
  return volume.use(async () => {
    const c = cacheOf(volume);
    const ref = await moment(volume, c, "REF", angle, site);
    if (!ref.sweep) return { cut: null, cuts: ref.cuts, complete: ref.over };
    const cut: CutParts = { REF: cloneSweep(ref.sweep) };
    let complete = ref.over;
    const take = async (m: "VEL" | "RHO" | "ZDR") => {
      const p = await (m === "VEL" ? velocity(volume, c, angle, site) : moment(volume, c, m, angle, site));
      complete &&= p.over;
      if (p.sweep) cut[m] = cloneSweep(p.sweep);
    };
    if (parts.includes("VEL") || parts.includes("ROT")) await take("VEL");
    if (parts.includes("ROT") && cut.VEL) cut.ROT = (await nrotAt(volume, c, angle, site))!.values.slice();
    if (parts.includes("RHO")) await take("RHO");
    if (parts.includes("ZDR")) await take("ZDR");
    return { cut, cuts: ref.cuts, complete };
  });
}
