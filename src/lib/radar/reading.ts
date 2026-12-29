/**
 * What the radar picture shows around a place, for people who can't see it: the rain that's here or coming, where the
 * nearest is, and which way it moves. Numbers only; the sentence is in reading-words.ts. The worker that makes the next
 * hour's estimate measures it (nowcast.worker.ts), along the same motion, so the two agree.
 *
 * The rules were written down first and checked on NOAA's own past pictures: ARCHITECTURE.md ("Radar in words") has
 * the counts. Change a number here only with a new count.
 */
import type { Motion } from "./nowcast";
import { latToY, lonToX, type Grid } from "./nowcast-view";

/** dBZ from which it rains or snows on the ground, about 0.6 mm an hour; fainter echoes often dry up on the way down. */
export const WET_DBZ = 20;
/** Fainter than this counts as nothing, though NOAA's picture has color for echoes down to about -27 dBZ. */
const FAINT_DBZ = 5;
/** Where the legend's words begin: moderate, heavy, hail likely. */
const STEPS = [35, 50, 65] as const;
/** An echo smaller than this is left out: wind farms, birds, a spot of noise. */
export const MIN_ECHO_KM2 = 12;
/** How much of an echo has to be that strong to be called so. */
const STRONG_KM2 = 4;
/** Stronger rain that passes this near is worth telling. */
const STRONGER_KM = 4;
/** Within this of the place it's here. */
export const HERE_KM = 2;
/** "Nearby": 60 miles. */
export const AROUND_KM = 97;
/** How far ahead it looks, in minutes. */
export const AHEAD_MIN = 60;
/** How far off its track rain may be, in km for every minute until then. */
const OFF_KM_PER_MIN = 0.2;
/** How much of the circle that makes has to be wet, within a quarter of an hour of the first drop, to count on it. */
const SURE_SHARE = 0.5;
/** An arrival further off than this is only said to be on its way: beyond a quarter of an hour the minutes were wrong as often as right. */
export const TIMED_MIN = 15;
/**
 * How much of what's within `HERE_KM` + 1 km of the place has to be that strong to tell the minutes: of the next step
 * nearly a third, of heavy rain a fifth of a circle that widens by `OFF_KM_PER_MIN`. Counted at 18,200 places with light or
 * moderate rain, at 70 random moments from April to September: ARCHITECTURE.md, "How soon".
 */
const HEAVIER_KM2 = 8;
const STRONG_SHARE = 0.2;
/** And so much of that circle, within so many minutes, for "may". */
const MAY_KM2 = 8;
export const MAY_MIN = 30;
/** Heavy rain this near to lighter rain that's here, or that passes, is told instead of it or with it: it's the same storm. */
const BESIDE_KM = 15;
/** Dry for this long before the rain has ended. */
const DRY_MIN = 10;
/** Slower than this, in km/h, it's going nowhere worth telling. */
const SLOW_KMH = 8;
/** Side of the picture it's read from: what gets here within the hour at 100 mph is on it. */
export const READING_KM = 320;

/** 5 to 10 dBZ, 10 to 15, 15 to 20. */
export type Faint = 5 | 10 | 15;

/** 1 light, 2 moderate, 3 heavy, 4 hail likely. */
export type Strength = 1 | 2 | 3 | 4;

export interface Echo {
  km: number;
  /** From the place, degrees clockwise from north. */
  deg: number;
  strength: Strength;
}

export type Going = "here" | "away" | "past" | "nowhere" | null;

export interface Reading {
  /** What's over the place now. */
  here: Strength | null;
  /** Whether that's over at least half of what's within `HERE_KM`. */
  broad: boolean;
  /** When that's over: minutes; null when it goes on for the hour, or nobody can tell. */
  ends: number | null;
  /** The next to get here, and in how many minutes. */
  coming: (Echo & { minutes: number }) | null;
  /** Stronger rain, by the legend's words, comes behind what's here or first to come: the front edge of a storm is no measure of it. */
  heavier: boolean;
  /** Until rain of the next word of the legend is over the place, when that's within a quarter of an hour; in minutes. */
  heavierIn: number | null;
  /** Until heavy rain is, the same way. */
  strongIn: number | null;
  /** Whether heavy rain comes close enough within half an hour that it may get here: it does 3 to 4 times in 10. */
  strongMay: boolean;
  /** The nearest, when none is here. Of a storm it's the heavy part: the edge is nearer, so once that had left the place the storm would seem to come back. */
  nearest: (Echo & { going: Going }) | null;
  /** Heavy rain within `BESIDE_KM`, when lighter rain is here. */
  beside: (Echo & { going: Going }) | null;
  /** Echoes too faint to be sure they reach the ground, and no others. */
  faint: boolean;
  /** Such a one over the place, when nothing stronger is: from how many dBZ (reading-words.ts has how often something falls from it). */
  over: Faint | null;
  /** Not a spot of 5 dBZ or more within `HERE_KM`, however small. */
  clear?: true;
  /** Whether there was enough to measure motion by. */
  moving: boolean;
  /** Where no radar looks, for a picture that says so (own/, `unseenAround`). */
  unseen?: { here: boolean; /** Whatever radar sees the place is far away. */ near: boolean; /** A part of what's within AROUND_KM that counts. */ part: boolean };
}

/** The grid a place is read from: `READING_KM` a side, a pixel per kilometer on the ground. */
export function readingGrid(lat: number, lon: number): Grid {
  const half = (READING_KM * 500) / Math.cos((lat * Math.PI) / 180);
  const [x, y] = [lonToX(lon), latToY(lat)];
  return { west: x - half, east: x + half, south: y - half, north: y + half, width: READING_KM, height: READING_KM };
}

/** What's marked this near to the place tells whether the radars that see it are far away, when it's so much of it. */
const NEAR_KM = 20;
const MOSTLY = 0.4;
/** How much of the circle around a place takes words when nobody sees it. */
const PART = 0.05;

/** What a picture's marks (own/stripes.ts: 1 no radar, 2 one far away) mean for the place in its middle. */
export function unseenAround(marks: Uint8Array, w: number): NonNullable<Reading["unseen"]> {
  const c = w / 2;
  const n = { here: 0, near: 0, part: 0 };
  marks.forEach((v, i) => {
    const km = v ? Math.hypot((i % w) + 0.5 - c, Math.floor(i / w) + 0.5 - c) : Infinity;
    if (km > AROUND_KM) return;
    if (km <= NEAR_KM) n.near++;
    if (v === 1) n.part++;
    if (v === 1 && km <= HERE_KM) n.here++;
  });
  const share = (count: number, km: number) => count / (Math.PI * km ** 2);
  return { here: share(n.here, HERE_KM) > 0.5, near: share(n.near, NEAR_KM) >= MOSTLY, part: share(n.part, AROUND_KM) >= PART };
}

/** 1 for each pixel of an echo of at least `min` pixels that hang together, corners too. `on`: whether a value is part of one. */
function echoes(dbz: Float32Array, w: number, min: number, on: (v: number) => boolean): Uint8Array {
  const out = new Uint8Array(dbz.length);
  const seen = new Uint8Array(dbz.length);
  const h = dbz.length / w;
  const todo: number[] = [];
  for (let i = 0; i < dbz.length; i++) {
    if (seen[i] || !on(dbz[i]!)) continue;
    seen[i] = 1;
    todo.length = 0;
    todo.push(i);
    for (let k = 0; k < todo.length; k++) {
      const [x, y] = [todo[k]! % w, Math.floor(todo[k]! / w)];
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const j = yy * w + xx;
          if (seen[j] || !on(dbz[j]!)) continue;
          seen[j] = 1;
          todo.push(j);
        }
    }
    if (todo.length >= min) for (const j of todo) out[j] = 1;
  }
  return out;
}

/** The motion at a point, in pixels a minute: between the middles of the four blocks around it. */
function motionAt(m: Motion, x: number, y: number): [number, number] {
  const fx = Math.max(0, Math.min(m.cols - 1, (x - m.ox) / m.block - 0.5));
  const fy = Math.max(0, Math.min(m.rows - 1, (y - m.oy) / m.block - 0.5));
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const [x1, y1] = [Math.min(m.cols - 1, x0 + 1), Math.min(m.rows - 1, y0 + 1)];
  const at = (a: Float32Array) =>
    (a[y0 * m.cols + x0]! * (x1 - fx || 1) + a[y0 * m.cols + x1]! * (fx - x0)) * (y1 - fy || 1) + (a[y1 * m.cols + x0]! * (x1 - fx || 1) + a[y1 * m.cols + x1]! * (fx - x0)) * (fy - y0);
  return [at(m.u), at(m.v)];
}

/**
 * Reads a picture with the place in its middle: `dbz` of a `w` pixels wide square, a pixel per kilometer, NaN where
 * there's no echo. `perMin`: how it moves, in pixels a minute, or null when there's too little to tell.
 */
export function readPicture(dbz: Float32Array, w: number, perMin: Motion | null): Reading {
  const h = dbz.length / w;
  const [cx, cy] = [w / 2, h / 2];
  const wet = echoes(dbz, w, MIN_ECHO_KM2, (v) => v >= WET_DBZ);
  /** The pixels within `r` of a point. */
  const around = (x: number, y: number, r: number, each: (i: number) => void) => {
    for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(h - 1, Math.ceil(y + r)); yy++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(w - 1, Math.ceil(x + r)); xx++) if ((xx + 0.5 - x) ** 2 + (yy + 0.5 - y) ** 2 <= r * r) each(yy * w + xx);
  };
  const wetAt = (x: number, y: number) => {
    let hit = false;
    around(x, y, HERE_KM, (i) => (hit ||= wet[i] === 1));
    return hit;
  };
  const strengthAt = (x: number, y: number, r: number): Strength => {
    const n = [0, 0, 0];
    around(x, y, r, (i) => {
      if (wet[i]) STEPS.forEach((s, k) => dbz[i]! >= s && n[k]!++);
    });
    return (1 + n.filter((x) => x >= STRONG_KM2).length) as Strength;
  };
  const echo = (x: number, y: number, r: number): Echo => ({ km: Math.hypot(x - cx, y - cy), deg: ((Math.atan2(x - cx, cy - y) * 180) / Math.PI + 360) % 360, strength: strengthAt(x, y, r) });

  // Where what's over the place in a minute, in two, … is now.
  const from: [number, number][] = [];
  if (perMin) {
    let [x, y] = [cx, cy];
    for (let t = 1; t <= AHEAD_MIN + DRY_MIN; t++) {
      const [u, v] = motionAt(perMin, x, y);
      [x, y] = [x - u, y - v];
      from.push([x, y]);
    }
  }
  const later = from.map(([x, y]) => wetAt(x, y));
  const out: Reading = { here: null, broad: false, ends: null, coming: null, heavier: false, heavierIn: null, strongIn: null, strongMay: false, nearest: null, beside: null, faint: false, over: null, moving: !!perMin };
  /** Stronger rain than `s` passes close by within the next half hour of minute `i`. */
  const strongerFrom = (i: number, s: Strength) => from.slice(i, i + 30).some(([x, y]) => strengthAt(x, y, STRONGER_KM) > s);
  /** When it gets heavier than `s`. */
  const soon = (s: Strength) => {
    const share = (i: number, dBZ: number, r: number) => {
      let [n, all] = [0, 0];
      around(...from[i]!, r, (j) => (all++, dbz[j]! >= dBZ && n++));
      return [n, n / all] as const;
    };
    for (let i = 0; i < Math.min(from.length, MAY_MIN) && s < 3; i++) {
      const timed = i < TIMED_MIN;
      if (timed && s === 1 && out.heavierIn === null && share(i, STEPS[0], HERE_KM + 1)[0] >= HEAVIER_KM2) out.heavierIn = i + 1;
      const [n, part] = share(i, STEPS[1], HERE_KM + 1 + OFF_KM_PER_MIN * (i + 1));
      if (n >= MAY_KM2) out.strongMay = true;
      if (timed && part >= STRONG_SHARE && out.strongIn === null) out.strongIn = i + 1;
    }
  };
  /** The nearest of these pixels within `km`, or within `km` of the pixel `of`; -1 without one. */
  const nearestOf = (on: Uint8Array, km: number, of?: number): number => {
    let best = -1;
    let d2 = of === undefined ? km ** 2 : Infinity;
    for (let i = 0; i < on.length; i++) {
      if (!on[i] || (of !== undefined && Math.hypot((i % w) - (of % w), Math.floor(i / w) - Math.floor(of / w)) > km)) continue;
      const d = ((i % w) + 0.5 - cx) ** 2 + (Math.floor(i / w) + 0.5 - cy) ** 2;
      if (d <= d2) [best, d2] = [i, d];
    }
    return best;
  };
  /** The echo at a pixel, and where it's going. */
  const told = (i: number): NonNullable<Reading["nearest"]> => {
    const [x, y] = [(i % w) + 0.5, Math.floor(i / w) + 0.5];
    let going: Going = null;
    if (perMin) {
      const [u, v] = motionAt(perMin, x, y);
      const speed = Math.hypot(u, v);
      const [rx, ry] = [x - cx, y - cy];
      const closest = -(rx * u + ry * v) / speed ** 2;
      going = speed * 60 < SLOW_KMH ? "nowhere" : closest <= 0 ? "away" : Math.hypot(rx + u * closest, ry + v * closest) <= Math.max(HERE_KM, 0.25 * Math.hypot(rx, ry)) ? "here" : "past";
    }
    return { ...echo(x, y, 6), going };
  };
  /** Heavy rain, but for a spot of it. */
  const heavy = echoes(dbz, w, STRONG_KM2, (v) => v >= STEPS[1]).map((on, i) => on & wet[i]!);
  if (wetAt(cx, cy)) {
    out.here = strengthAt(cx, cy, HERE_KM + 1);
    let [n, all] = [0, 0];
    around(cx, cy, HERE_KM, (i) => (all++, (n += wet[i]!)));
    out.broad = n >= all / 2;
    soon(out.here);
    out.heavier = strongerFrom(0, out.here);
    const end = later.findIndex((_, i) => i < AHEAD_MIN && i + DRY_MIN <= later.length && !later.slice(i, i + DRY_MIN).includes(true));
    if (end >= 0) out.ends = end + 1;
    const i = out.here < 3 ? nearestOf(heavy, BESIDE_KM) : -1;
    if (i >= 0) out.beside = told(i);
    return out;
  }
  const faint = echoes(dbz, w, MIN_ECHO_KM2, (v) => v >= FAINT_DBZ);
  let most = -Infinity;
  let any = false;
  around(cx, cy, HERE_KM, (i) => {
    if (dbz[i]! >= FAINT_DBZ) any = true;
    if (faint[i]) most = Math.max(most, dbz[i]!);
  });
  if (!any) out.clear = true;
  // (A speck of 20 dBZ and more that's too small for rain counts as the step below.)
  if (most >= FAINT_DBZ) out.over = most >= 15 ? 15 : most >= 10 ? 10 : 5;
  /** Whether rain `i` minutes away is wide enough to get here even when it goes a little off its track. */
  const sure = (i: number) => {
    let most = 0;
    for (let k = i; k < Math.min(from.length, i + 15); k++) {
      let [n, all] = [0, 0];
      around(...from[k]!, HERE_KM + OFF_KM_PER_MIN * (i + 1), (j) => (all++, (n += wet[j]!)));
      most = Math.max(most, all ? n / all : 0);
    }
    return most >= SURE_SHARE;
  };
  const first = later.findIndex((wet, i) => wet && i < AHEAD_MIN && sure(i));
  if (first >= 0) {
    out.coming = { ...echo(...from[first]!, 6), minutes: first + 1 };
    out.heavier = strongerFrom(first, out.coming.strength);
    soon(out.coming.strength);
  }

  const edge = nearestOf(wet, AROUND_KM);
  if (edge >= 0) {
    out.nearest = told(edge);
    // Lighter rain on its way is told of itself; what leaves or passes by its heavy part, wherever that is from the edge.
    const { strength, going } = out.nearest;
    const i = strength >= 3 || going !== "here" ? nearestOf(heavy, BESIDE_KM, edge) : -1;
    if (i >= 0) out.nearest = { ...told(i), ...(going === "here" && { going }) };
  } else {
    for (let i = 0; i < faint.length && !out.faint; i++) out.faint = faint[i] === 1 && ((i % w) + 0.5 - cx) ** 2 + (Math.floor(i / w) + 0.5 - cy) ** 2 <= AROUND_KM ** 2;
  }
  return out;
}
