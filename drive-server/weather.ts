/**
 * The weather at many places at once, each at the hour somebody drives by, from our own forecast's files.
 *
 * The rules are those that were measured against airport reports (drive-weather/README.md): changed ones have to be
 * measured again, because the page says how much they miss. Values are those of the nearest point, never a mean: fog or
 * ice at one of four points would disappear in it. Foreseen of what was seen along 60 miles, 6 and 24 hours ahead, and
 * how often it's right:
 *   cold months   snow that takes away the view 79, 76 % (31, 29 right); ice possible 60, 63 % (19); thick fog 56, 29 %
 *                 (43, 38); gusts of 40 mph 58, 53 % (44, 43)
 *   warm months   thunder 47, 32 % (38, 35); heavy rain 53, 30 % (20); thick fog 30, 16 % (29, 35); gusts 18, 17 % (24)
 */
import { COLS, keptSquares, NX, NY, SIDE, toPoint } from "../forecast-server/grid";
import { NONE } from "../forecast-server/load";
import type { Run } from "../forecast-server/store";
import { KINDS, NO_FORECAST } from "../src/lib/drive/kinds";

const HOUR = 3_600_000;
const MPH = 0.44704;
/** Points of the Blend's grid (2.5 km) to each side: 25 km, and half of it. */
const AROUND = 10;
const CLOSE = 5;
/** What is looked for around a place as well. */
const WIDE: readonly string[] = ["ice1", "storm1"];
/** Values from a run less than this many hours old go by the rules measured at 6 hours, others by those at 24. */
const NEAR_H = 12;

const FIELDS = ["temp", "gust", "vis", "rain1", "ice1", "pop1", "storm1", "hrrr-gust", "snow-chance", "freezing-chance", "sleet-chance", "hrrr-vis"] as const;
type Id = (typeof FIELDS)[number];
/** Without one of these nothing is said about a place: silence would look like good weather. */
const NEEDED: readonly Id[] = ["temp", "snow-chance", "freezing-chance", "sleet-chance", "ice1", "vis", "gust"];

/** Places of the kept squares among them, by number. */
let places: Map<number, number> | null = null;
const placeOf = (id: number) => (places ??= new Map(Array.from(keptSquares(), (s, k) => [s, k]))).get(id);

interface Part {
  began: number;
  /** For each hour of the run (since 1970), by field, the value at each place. */
  value(id: Id, hour: number, place: number): number | null;
  /** The most of it within so many points of the grid. */
  around(id: "ice1" | "storm1", hour: number, place: number, points: number): number | null;
}

/** What one run has at these places. Each square is read once, whoever needs it. */
async function partOf(run: Run, at: readonly (readonly [lat: number, lon: number])[]): Promise<Part> {
  const began = run.info.began / HOUR;
  const points = at.map(([lat, lon]) => {
    const [x, y] = toPoint(lat, lon);
    return [Math.round(x), Math.round(y)] as const;
  });
  const where = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= NX || j >= NY) return null;
    const square = placeOf(Math.floor(j / SIDE) * COLS + Math.floor(i / SIDE));
    return square === undefined ? null : ([square, (j % SIDE) * SIDE + (i % SIDE)] as const);
  };
  const own = points.map(([i, j]) => where(i, j));
  const wide = points.map(([i, j]) => {
    const out: (readonly [square: number, point: number, away: number])[] = [];
    for (let y = -AROUND; y <= AROUND; y++)
      for (let x = -AROUND; x <= AROUND; x++) {
        const p = where(i + x, j + y);
        if (p) out.push([...p, Math.max(Math.abs(x), Math.abs(y))]);
      }
    return out;
  });
  const read = new Map<Id, { unit: number; steps: Map<number, number>; count: number; squares: Map<number, Int16Array> }>();
  await Promise.all(
    run.info.fields.map(async ({ id, unit, hours }) => {
      if (!FIELDS.includes(id as Id)) return;
      const squares = new Map<number, Int16Array>();
      const wanted = new Set((WIDE.includes(id) ? wide.flat() : own.filter((p) => p !== null)).map((p) => p[0]));
      await Promise.all([...wanted].map(async (k) => squares.set(k, await run.square(id, k, hours.length))));
      read.set(id as Id, { unit, steps: new Map(hours.map((h, i) => [h, i])), count: hours.length, squares });
    }),
  );
  const one = (id: Id, hour: number, p: readonly [square: number, point: number, away?: number] | null) => {
    const f = read.get(id);
    const step = f?.steps.get(hour - began);
    if (!f || !p || step === undefined) return null;
    const v = f.squares.get(p[0])![p[1] * f.count + step]!;
    return v === NONE ? null : v * f.unit;
  };
  return {
    began,
    value: (id, hour, place) => one(id, hour, own[place]!),
    around: (id, hour, place, points) => wide[place]!.reduce<number | null>((most, p) => {
      const v = p[2] <= points ? one(id, hour, p) : null;
      return v === null ? most : Math.max(most ?? 0, v);
    }, null),
  };
}

export interface Weather {
  /** What there is at a place at a time (epoch ms), as bits, or `NO_FORECAST`. */
  kinds(place: number, time: number): number;
  temp(place: number, time: number): number | null;
}

/** `runs`: the newest first. Each fills what the ones before it don't have. */
export async function weatherAt(runs: readonly Run[], at: readonly (readonly [lat: number, lon: number])[]): Promise<Weather> {
  const parts = await Promise.all(runs.map((run) => partOf(run, at)));
  /** The value and how old its run is then. From the 37th hour on files have every third hour only: then the one beside it. */
  const find = <T>(hour: number, get: (p: Part, hour: number) => T | null): { v: T; age: number } | null => {
    for (const h of [hour, hour - 1, hour + 1])
      for (const p of parts) {
        const v = get(p, h);
        if (v !== null) return { v, age: hour - p.began };
      }
    return null;
  };
  const value = (id: Id, hour: number, place: number) => find(hour, (p, h) => p.value(id, h, place));
  const most = (id: Id, hour: number, place: number) => Math.max(...[hour - 1, hour, hour + 1].map((h) => value(id, h, place)?.v ?? -Infinity));

  return {
    temp: (place, time) => value("temp", Math.round(time / HOUR), place)?.v ?? null,
    kinds(place, time) {
      const hour = Math.round(time / HOUR);
      const got = (id: Id) => value(id, hour, place)?.v ?? null;
      if (NEEDED.some((id) => got(id) === null)) return NO_FORECAST;
      const near = value("snow-chance", hour, place)!.age < NEAR_H;
      const frozen = got("freezing-chance")! + got("sleet-chance")!;
      const foggy = (id: Id) => (got(id) ?? Infinity) < 800;
      const windy = (id: Id, mph: number) => (got(id) ?? 0) >= mph * MPH;
      const lowest = Math.min(...[hour - 1, hour, hour + 1].map((h) => value("vis", h, place)?.v ?? Infinity));

      let bits = 0;
      if (near ? frozen >= 30 : got("ice1")! >= 0.25) bits |= KINDS.iceLikely;
      else if (near ? (find(hour, (p, h) => p.around("ice1", h, place, AROUND))?.v ?? 0) >= 0.099 : most("freezing-chance", hour, place) + most("sleet-chance", hour, place) >= 20) bits |= KINDS.icePossible;
      const snow = most("snow-chance", hour, place);
      if (snow >= 50) bits |= KINDS.snow;
      else if (snow >= 20) bits |= KINDS.someSnow;
      if (near ? foggy("vis") || foggy("hrrr-vis") : lowest < 800) bits |= KINDS.fog;
      if (near ? windy("gust", 35) || windy("hrrr-gust", 45) : most("gust", hour, place) >= 35 * MPH) bits |= KINDS.gusts;
      if ((got("rain1") ?? 0) >= (near ? 1.95 : 2.95) && snow < 50) bits |= KINDS.heavyRain;
      else if ((got("pop1") ?? 0) >= 50 && snow < 20) bits |= KINDS.rain;
      if ((find(hour, (p, h) => p.around("storm1", h, place, near ? AROUND : CLOSE))?.v ?? 0) >= 15) bits |= KINDS.thunder;
      return bits;
    },
  };
}
