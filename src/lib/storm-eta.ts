/**
 * Radar storm cells heading for a place: when each arrives, how strong it is
 * and how it's moving. The server answers this for one point
 * (/api/storm-eta) so phones never download the whole country's cells.
 */
import type { StormCell } from "./feeds/storm-cells";
import { CELL_OLD_MS, type CellLevel } from "./feeds/cell-track";
import { cellEta, cellHeading, cellSeverity } from "./feeds/cell-path";
import { cellDanger, dangerWith, hailUnseen } from "./feeds/hail-unseen";
import { bearingDeg, destination, haversineKm, type LatLon } from "./geo";
import type { StormWarned } from "./rotation-rule";
import { isClear, isRotating, placeNow, rotationTold } from "./rotation-told";
import { oneEach } from "./one-each";
import { allWeak, isWeak } from "./only-rain";
import { mayBeNone } from "./storm-word";

/** A cell this strong (dBZ) counts as a thunderstorm worth knowing about even without hail or rotation. */
export const STRONG_DBZ = 50;
/** Cells passing within this distance either side of the place count as arriving. */
export const CORRIDOR_KM = 10;
/** A rotating cell that misses that corridor but comes this close (10 miles) is told as passing nearby. */
export const PASS_KM = 16;
/** The middle of a storm this near (3 miles) is over the place or right beside it: "moving away" would sound like the all-clear. */
export const OVER_KM = 5;

export interface IncomingStorm {
  id: string;
  /** The names other radars give the same storm (lib/one-each): what was told of one of them was told of this. */
  also?: string[];
  /** Minutes until it reaches the place (from now). */
  etaMin: number;
  /** Epoch ms of arrival. */
  arrivesAt: number;
  level: CellLevel;
  /** How far away it is now: moved on from where the radar last saw it, like `etaMin`. */
  distanceKm: number;
  /** Direction it moves toward, degrees, and speed in knots. */
  headingDeg: number;
  speedKt: number;
  maxHailIn: number | null;
  maxDbz: number | null;
  tvs: StormCell["tvs"];
  meso: number | null;
  radar: string;
  stormId: string;
  /** Where the radar last saw it. */
  lat: number;
  lon: number;
  /** For a rotating one: it's known that no official warning for a storm holds at it or beside it. Missing when one does, or nobody knows. */
  unwarned?: true;
  /** Too far from every radar that lists it to tell hail: nobody may read "none" there. */
  hailUnseen?: true;
  /** By one of its entries it's over the place or right beside it already (`stormOver`): when the radar saw it, epoch ms. A slow one has an arrival all the same, of its middle. */
  over?: number;
  /** It's told for its rain alone (lib/only-rain): the page says so by the warnings it has, the server for the notifications. */
  onlyRain?: true;
  /** From the server, for the notifications: it turns, but not so that it may lead as a rotating storm (`turning` has it too). */
  turns?: true;
  /** From the server alone: too little speaks for a storm to send a notification (lib/storm-word). */
  quiet?: true;
  /** For the page, in the cold: it's rain or snow, by the radar. The notification stays. */
  echo?: true;
}

/**
 * A rotating cell (tornado vortex signature or mesocyclone) that will pass
 * nearby without reaching the place. Never one of the `storms`: nothing
 * arrives, so nothing that announces arrivals may read these.
 */
export interface PassingStorm {
  id: string;
  also?: string[];
  /** Minutes until it is closest (from now), and that moment in epoch ms. */
  passesInMin: number;
  passesAt: number;
  /** How far from the place it is then, and in which direction from the place (degrees). */
  closestKm: number;
  sideDeg: number;
  /** 4 with a tornado vortex signature, 3 with a mesocyclone. */
  level: CellLevel;
  /** How far away it is now: moved on from where the radar last saw it. */
  distanceKm: number;
  /** Direction it moves toward, degrees, and speed in knots. */
  headingDeg: number;
  speedKt: number;
  maxHailIn: number | null;
  maxDbz: number | null;
  tvs: StormCell["tvs"];
  meso: number | null;
  radar: string;
  stormId: string;
  /** Where the radar last saw it. */
  lat: number;
  lon: number;
  /** For a rotating one: it's known that no official warning for a storm holds at it or beside it. Missing when one does, or nobody knows. */
  unwarned?: true;
  hailUnseen?: true;
  over?: number;
  /** Only of one that arrives. */
  echo?: undefined;
}

export interface StormEtaResponse {
  storms: IncomingStorm[];
  /**
   * Rotating storms passing nearby. A field of its own, so apps that only know
   * `storms` ignore it; missing from answers saved by older versions.
   */
  passing?: PassingStorm[];
  /** Everything on its way, also what `storms` leaves out, is weak rain alone and so is what is within 10 miles (`onlyWeak`). */
  weak?: true;
  /**
   * Rotating storms, arriving or passing, that don't lead: a line each in the storm tracking (`turningStorms`). A field
   * of its own: the notifications, on phones with older versions too, read `storms` and mustn't tell of these.
   */
  turning?: (IncomingStorm | PassingStorm)[];
  /** A strong storm is over the place or right beside it (`stormOver`): when the radar saw it, epoch ms. It has no arrival any more. */
  over?: number;
  /** Where those are now. */
  overAt?: LatLon[];
  /** From the server alone: none of them is a storm (lib/storm-word). */
  overRain?: true;
  /** A strong storm is within `PASS_KM` of the place now: one that was due here may still be. */
  near?: boolean;
  /** All that are so near may be no storm by the radars' list alone (`mayBeNone`), and by the server's word no flash was seen within 10 miles of the place. Without it one of them may be more. */
  nearRain?: true;
  /** A strong storm was over the place (then), due here (then), or near it by the last scan of a radar that has stopped sending (lib/silent-radar). */
  lost?: { over?: number; due?: number };
  /** When the radar data was fetched. */
  updated: string;
}

/** Whether a cell is strong enough to show and announce. */
export const isNotableCell = (c: Pick<StormCell, "tvs" | "meso" | "maxHailIn" | "severeHailProb" | "maxDbz">) =>
  cellSeverity(c) >= 1 || (c.maxDbz ?? 0) >= STRONG_DBZ;

const danger = (s: { level: CellLevel; hailUnseen?: true; maxDbz: number | null }) => dangerWith(s.level, !!s.hailUnseen, s.maxDbz);

/** The next one, then the most dangerous, in order of time: behind five ordinary storms a tornado signature was cut off, from the page and the notifications. */
function worth<T extends { level: CellLevel; hailUnseen?: true; maxDbz: number | null }>(soonest: readonly T[], limit: number): T[] {
  const kept = new Set([...soonest.slice(0, 1), ...soonest.slice(1).sort((a, b) => danger(b) - danger(a))].slice(0, limit));
  return soonest.filter((s) => kept.has(s));
}

/** Only the weakest rotation, which the radars see in nearly every bright band, or a small chance of hail: neither strong rain nor hail. */
const isFaint = (s: IncomingStorm) => danger(s) < 2 && (s.maxDbz ?? STRONG_DBZ) < STRONG_DBZ && (s.maxHailIn ?? 0) < 0.5;
/**
 * The short list, and when it has a `mild` one (winter rain) or a faint one, as many of `every` one on the way that are more than that:
 * by its order five echoes of 48 dBZ with a weak rotation hid rain of 60 dBZ behind them. Nothing is taken off it.
 */
export function withOthers<T extends IncomingStorm>(every: readonly T[], short: (s: T) => boolean, mild: (s: T) => boolean, many = 5): T[] {
  /** Behind such ones: the next that are more. */
  const behind = (less: (s: T) => boolean) => (every.some((s) => short(s) && less(s)) ? every.filter((s) => !less(s)).slice(0, many) : []);
  const others = [...behind(mild), ...behind((s) => mild(s) || isFaint(s))];
  return every.filter((s) => short(s) || others.includes(s));
}

/** Whether a notable cell, moved on to where it is now, is over the place or right beside it. `km`: or this near. */
const isOver = (c: StormCell, p: LatLon, now: number, km = OVER_KM) => isNotableCell(c) && now - Date.parse(c.time) <= CELL_OLD_MS && haversineKm(placeNow(c, now), p) <= km;
const lastSeen = (cells: readonly StormCell[]) => Math.max(...cells.map((c) => Date.parse(c.time)));

export const overCells = (cells: readonly StormCell[], p: LatLon, now: number) => cells.filter((c) => isOver(c, p, now));

/** The strong storms over the place, and whether one is near: those parts of an answer (`StormEtaResponse`). */
export function overhead(cells: readonly StormCell[], p: LatLon, now: number): Pick<StormEtaResponse, "over" | "overAt" | "near" | "nearRain"> {
  const over = overCells(cells, p, now);
  const near = cells.filter((c) => isOver(c, p, now, PASS_KM));
  return { ...(over.length > 0 && { over: lastSeen(over), overAt: over.map((c) => placeNow(c, now)).map(({ lat, lon }) => ({ lat, lon })) }), near: near.length > 0, ...(near.length > 0 && near.every(mayBeNone) && { nearRain: true as const }) };
}

/**
 * Whether everything on its way is weak rain alone, and everything within 10 miles as weak. `every`: all on their way, not
 * the few that are told: a strong one can come behind five weak ones. Not from June to August: there a warning came within
 * the hour at 0.5 of 100 such places, on 1,004 looks, too few to go by (`officialNow` in lib/opening has the others).
 */
export const onlyWeak = (cells: readonly StormCell[], p: LatLon, now: number, every: readonly IncomingStorm[]): boolean => ![5, 6, 7].includes(new Date(now).getUTCMonth()) && allWeak(every) && cells.every((c) => isWeak(c) || !isOver(c, p, now, PASS_KM));

/** Farther than this no storm comes within the hour. */
const REACH_KM = 250;
/** And so far one can have gone since the radar saw it (`CELL_OLD_MS`), at 350 km/h, with what counts as near. */
const LOOK_KM = REACH_KM + 150;

/**
 * The cells that can matter at a place: all else here gives the same for these as for the whole country's. On a storm day
 * those are 900, gone through six times for each place somebody asks about.
 */
export function cellsNear(cells: readonly StormCell[], p: LatLon): StormCell[] {
  const lon = LOOK_KM / 111 / Math.max(0.05, Math.cos((Math.min(89, Math.abs(p.lat) + LOOK_KM / 111) * Math.PI) / 180));
  return cells.filter((c) => {
    const dLon = Math.abs(c.lon - p.lon);
    return Math.abs(c.lat - p.lat) * 111 <= LOOK_KM && Math.min(dLon, 360 - dLon) <= lon;
  });
}

/** One storm, as all radars that list it see it. */
interface Storm extends StormCell {
  /** The names the other radars give it. */
  also: string[];
  /** How its rotation is told: by the entry that shows it most. Its `tvs` and `meso` are that one's. */
  told: ReturnType<typeof rotationTold>;
  hailUnseen: boolean;
  over: number | null;
}

const worst = (cells: readonly StormCell[]): StormCell | undefined =>
  [...cells].sort((a, b) => cellDanger(b) - cellDanger(a) || (b.maxHailIn ?? 0) - (a.maxHailIn ?? 0) || (b.maxDbz ?? 0) - (a.maxDbz ?? 0) || Date.parse(b.time) - Date.parse(a.time) || a.id.localeCompare(b.id))[0];
const most = (all: readonly (number | null)[]) => all.reduce((x, y) => (x == null || y == null ? (x ?? y) : Math.max(x, y)), null);

/**
 * The storms around a place, each once (lib/one-each). The entry by which it's here soonest gives its place and time:
 * no radar's track takes an arrival away that another sees, or makes it later. Where none arrives, the more dangerous one
 * does. Its rotation is that of the entry that shows it most; hail, and how strong the rain is, the most that any gives.
 */
function storms(cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned): readonly Storm[] {
  const last = worked.get(cells);
  if (last && last.p.lat === p.lat && last.p.lon === p.lon && last.now === now && last.warned === warned) return last.all;
  const all = workOut(cells, p, now, warned);
  worked.set(cells, { p: { lat: p.lat, lon: p.lon }, now, warned, all });
  return all;
}

/** The last answer for each list: those arriving, passing and turning at a place are told from the same storms. */
const worked = new WeakMap<readonly StormCell[], { p: LatLon; now: number; warned: StormWarned; all: readonly Storm[] }>();

function workOut(cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned): Storm[] {
  const near = cells.filter((c) => (isNotableCell(c) || isRotating(c)) && Math.abs(c.lat - p.lat) * 111 <= REACH_KM && haversineKm(c, p) <= REACH_KM);
  return oneEach(near, now).map((all) => {
    const eta = new Map(all.map((c) => [c, cellEta(c, p, { now, corridorKm: CORRIDOR_KM }) ?? Infinity]));
    const soonest = Math.min(...eta.values());
    const telling = (how: Storm["told"]) => worst(all.filter((c) => rotationTold(c, now, warned) === how));
    const turns = telling("leads") ?? telling("line");
    const one = soonest < Infinity ? worst(all.filter((c) => eta.get(c) === soonest))! : (turns ?? worst(all)!);
    return {
      ...one,
      // Rotation that isn't told at all counts for nothing here: only the rain and hail do.
      ...(turns ? { tvs: turns.tvs, meso: turns.meso } : isRotating(one) && { tvs: null, meso: null }),
      maxHailIn: most(all.map((c) => c.maxHailIn)),
      maxDbz: most(all.map((c) => c.maxDbz)),
      severeHailProb: most(all.map((c) => c.severeHailProb)),
      hailProb: most(all.map((c) => c.hailProb)),
      hailUnseen: all.every(hailUnseen),
      over: all.some((c) => isOver(c, p, now)) ? lastSeen(all.filter((c) => isOver(c, p, now))) : null,
      also: all.filter((c) => c !== one).map((c) => c.id),
      told: turns ? rotationTold(turns, now, warned) : null,
    };
  });
}

/** Notable cells arriving within the hour, soonest first (strongest first on ties). `warned`: see lib/rotation-rule. */
export const incomingStorms = (cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned, limit = 5) =>
  // Its rotation is told here only when it may lead (lib/rotation-rule): else it counts as the rain and hail it brings.
  arriving(storms(cells, p, now, warned).map((c) => (c.told === "line" ? { ...c, tvs: null, meso: null } : c)), p, now, warned, limit);

function arriving(all: readonly Storm[], p: LatLon, now: number, warned: StormWarned, limit = 5): IncomingStorm[] {
  const out: IncomingStorm[] = [];
  for (const c of all) {
    if (!c.motion || !isNotableCell(c)) continue;
    const eta = cellEta(c, p, { now, corridorKm: CORRIDOR_KM });
    if (eta == null) continue;
    const headingDeg = cellHeading(c.motion);
    const moved = (c.motion.speedKt * 1.852 * Math.max(0, now - Date.parse(c.time) || 0)) / 3_600_000;
    out.push({
      id: c.id,
      ...(c.also.length > 0 && { also: c.also }),
      etaMin: Math.max(0, Math.round(eta)),
      arrivesAt: now + Math.round(eta * 60_000),
      level: cellSeverity(c),
      distanceKm: Math.round(haversineKm(destination(c, headingDeg, moved), p) * 10) / 10,
      headingDeg: Math.round(headingDeg),
      speedKt: Math.round(c.motion.speedKt),
      maxHailIn: c.maxHailIn,
      maxDbz: c.maxDbz,
      tvs: c.tvs,
      meso: c.meso,
      radar: c.radar,
      stormId: c.stormId,
      lat: c.lat,
      lon: c.lon,
      ...(isRotating(c) && isClear(c, now, warned) && { unwarned: true }),
      ...(c.hailUnseen && { hailUnseen: true }),
      ...(c.over != null && { over: c.over }),
    });
  }
  return worth(out.sort((a, b) => a.etaMin - b.etaMin || b.level - a.level), limit);
}

/** Rotating cells that miss the place but pass within PASS_KM in the next hour, soonest first (most serious first on ties). */
export const passingStorms = (cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned, limit = 3) =>
  goingBy(storms(cells, p, now, warned).filter((c) => c.told === "leads"), p, now, warned, limit);

function goingBy(all: readonly Storm[], p: LatLon, now: number, warned: StormWarned, limit = 3): PassingStorm[] {
  const out: PassingStorm[] = [];
  for (const c of all) {
    if (!c.motion) continue;
    // One that reaches the corridor is an arriving storm, and is only that.
    if (cellEta(c, p, { now, corridorKm: CORRIDOR_KM }) != null) continue;
    const min = cellEta(c, p, { now, corridorKm: PASS_KM });
    if (min == null) continue;
    const headingDeg = cellHeading(c.motion);
    const kmPerMin = (c.motion.speedKt * 1.852) / 60;
    const elapsedMin = Math.max(0, now - Date.parse(c.time) || 0) / 60_000;
    const closest = destination(c, headingDeg, kmPerMin * (elapsedMin + min));
    out.push({
      id: c.id,
      ...(c.also.length > 0 && { also: c.also }),
      passesInMin: Math.max(0, Math.round(min)),
      passesAt: now + Math.round(min * 60_000),
      closestKm: Math.round(haversineKm(p, closest) * 10) / 10,
      sideDeg: Math.round(bearingDeg(p, closest)) % 360,
      level: cellSeverity(c),
      distanceKm: Math.round(haversineKm(destination(c, headingDeg, kmPerMin * elapsedMin), p) * 10) / 10,
      headingDeg: Math.round(headingDeg),
      speedKt: Math.round(c.motion.speedKt),
      maxHailIn: c.maxHailIn,
      maxDbz: c.maxDbz,
      tvs: c.tvs,
      meso: c.meso,
      radar: c.radar,
      stormId: c.stormId,
      lat: c.lat,
      lon: c.lon,
      ...(isRotating(c) && isClear(c, now, warned) && { unwarned: true }),
      ...(c.hailUnseen && { hailUnseen: true }),
      ...(c.over != null && { over: c.over }),
    });
  }
  return worth(out.sort((a, b) => a.passesInMin - b.passesInMin || b.level - a.level), limit);
}

/** The rotating cells that only get a line (lib/rotation-rule), arriving or passing, with their rotation. The same storm can be among the arriving ones too, for its rain and hail. */
export function turningStorms(cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned): (IncomingStorm | PassingStorm)[] {
  const turning = storms(cells, p, now, warned).filter((c) => c.told === "line");
  return [...arriving(turning, p, now, warned), ...goingBy(turning, p, now, warned)];
}
