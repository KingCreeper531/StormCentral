/**
 * Reads the published outlook without trusting any of it: every field of every area is checked and copied, and an area
 * with anything wrong is left out. What's shown beside official warnings must never be what breaks the page.
 */
import { US_STATES } from "../us-states";
import BALLOONS from "./balloons.json";
import type { AutoArea, AutoOutlook, BalloonCheck, Spread, StatePart } from "./types";

/** A file larger than this isn't ours: a big day's has some 60 KB. */
export const MAX_BYTES = 1_000_000;
export const MAX_AREAS = 40;
const MAX_POINTS = 3000;
const PARTS: ReadonlySet<string> = new Set<StatePart>(["n", "ne", "e", "se", "s", "sw", "w", "nw", "middle", "all"]);
const FAR: ReadonlySet<string> = new Set(["AK", "HI", "PR", "VI", "GU", "MP", "AS"]);
const TOWNS: ReadonlySet<string> = new Set(Object.values(BALLOONS).map((b) => b.name));

type Raw = Record<string, unknown>;
/** Anything that isn't as it has to be ends the reading of its area. */
class Bad extends Error {}
const object = (v: unknown): Raw => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Bad();
  return v as Raw;
};
const list = (v: unknown, min: number, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length < min || v.length > max) throw new Bad();
  return v;
};
const number = (v: unknown, min: number, max: number): number => {
  if (typeof v !== "number" || !(v >= min && v <= max)) throw new Bad();
  return v;
};
const time = (v: unknown): string => {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) || !Number.isFinite(Date.parse(v))) throw new Bad();
  return new Date(v).toISOString();
};
const spread = (v: unknown, min: number, max: number): Spread => {
  const [a, b, c] = list(v, 3, 3).map((x) => number(x, min, max)) as Spread;
  if (a > b || b > c) throw new Bad();
  return [a, b, c];
};

function balloon(v: unknown): BalloonCheck | null {
  if (v === null) return null;
  const b = object(v);
  if (typeof b.name !== "string" || !TOWNS.has(b.name)) throw new Bad();
  const air = (x: unknown) => {
    const a = object(x);
    return { cape: number(a.cape, 0, 15_000), dew: number(a.dew, -80, 40), shear: number(a.shear, 0, 150) };
  };
  return { name: b.name, time: time(b.time), km: number(b.km, 0, 500), measured: air(b.measured), model: air(b.model) };
}

function area(v: unknown): AutoArea {
  const a = object(v);
  if (typeof a.id !== "string" || !/^[\w:.-]{1,40}$/.test(a.id)) throw new Bad();
  const ring = list(a.ring, 4, MAX_POINTS).map((p): [number, number] => {
    const [lon, lat] = list(p, 2, 2);
    return [number(lon, -135, -55), number(lat, 18, 56)];
  });
  const states = list(a.states, 1, 10).map((x) => {
    const s = object(x);
    if (typeof s.code !== "string" || !Object.hasOwn(US_STATES, s.code) || FAR.has(s.code) || typeof s.part !== "string" || !PARTS.has(s.part)) throw new Bad();
    return { code: s.code, part: s.part as StatePart };
  });
  const [chance, place, air, model, motion, radar] = [object(a.chance), object(a.place), object(a.air), object(a.model), object(object(a.model).motion), object(a.radar)];
  const share = (x: unknown) => number(x, 0, 1);
  const s = a.stations === null ? null : object(a.stations);
  return {
    id: a.id,
    ring,
    km2: number(a.km2, 1000, 10_000_000),
    states,
    chance: { any: share(chance.any), tornado: share(chance.tornado), hail: share(chance.hail), wind: share(chance.wind) },
    place: { middle: share(place.middle), most: share(place.most) },
    air: { cape: spread(air.cape, 0, 15_000), cin: spread(air.cin, -5000, 0), shear: spread(air.shear, 0, 150), spin: spread(air.spin, -3000, 3000), base: spread(air.base, 0, 15_000), dew: spread(air.dew, -80, 40) },
    model: {
      storms: share(model.storms),
      from: model.from === null ? null : time(model.from),
      to: model.to === null ? null : time(model.to),
      wind: number(model.wind, 0, 150),
      motion: { speed: number(motion.speed, 0, 150), to: number(motion.to, 0, 360) },
    },
    radar: { strong: number(radar.strong, 0, 100_000), hail: number(radar.hail, 0, 500) },
    balloon: balloon(a.balloon),
    stations: s && { count: number(s.count, 1, 10_000), time: time(s.time), temp: number(s.temp, -60, 60), dew: number(s.dew, -60, 60) },
  };
}

/** The outlook with its good areas. Throws when the file as a whole can't be used, or when it has areas and none is good. */
export function readAutoOutlook(raw: unknown): AutoOutlook {
  const o = object(raw);
  if (o.v !== 1) throw new Bad();
  const all = list(o.areas, 0, 1000).slice(0, MAX_AREAS);
  const areas = all.flatMap((v) => {
    try {
      return [area(v)];
    } catch (err) {
      if (err instanceof Bad) return [];
      throw err;
    }
  });
  if (all.length && !areas.length) throw new Bad();
  return { v: 1, run: time(o.run), made: time(o.made), radar: time(o.radar), from: time(o.from), to: time(o.to), areas };
}
