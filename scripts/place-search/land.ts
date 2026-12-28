/** Where the land is: a town saved out at sea would get the warnings for boats. */
import { getWater, shapes } from "./sources";

type Ring = Float64Array;
/** Squares of a quarter degree, each with the areas that touch it. */
const PER_DEGREE = 4;
const squareOf = (lat: number, lon: number) => Math.floor((lat + 90) * PER_DEGREE) * 360 * PER_DEGREE + Math.floor((lon + 180) * PER_DEGREE);

export class Areas {
  private squares = new Map<number, { rings: Ring[]; is: string }[]>();
  /** `is`: what the area is, for `at`. */
  add(rings: Ring[], is = "") {
    let w = 180, e = -180, s = 90, n = -90;
    for (const r of rings)
      for (let i = 0; i < r.length; i += 2) {
        w = Math.min(w, r[i]!);
        e = Math.max(e, r[i]!);
        s = Math.min(s, r[i + 1]!);
        n = Math.max(n, r[i + 1]!);
      }
    for (let y = Math.floor(s * PER_DEGREE); y <= n * PER_DEGREE; y++)
      for (let x = Math.floor(w * PER_DEGREE); x <= e * PER_DEGREE; x++) {
        const k = squareOf((y + 0.5) / PER_DEGREE, (x + 0.5) / PER_DEGREE);
        const list = this.squares.get(k);
        if (list) list.push({ rings, is });
        else this.squares.set(k, [{ rings, is }]);
      }
  }
  /** What the area around a point is, or null in none. */
  at(lat: number, lon: number): string | null {
    return (this.squares.get(squareOf(lat, lon)) ?? []).find(({ rings }) => liesIn(rings, lat, lon))?.is ?? null;
  }
  has(lat: number, lon: number): boolean {
    return this.at(lat, lon) !== null;
  }
}

function liesIn(rings: Ring[], lat: number, lon: number): boolean {
  let odd = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
      if (r[i + 1]! > lat !== r[j + 1]! > lat && lon < ((r[j]! - r[i]!) * (lat - r[i + 1]!)) / (r[j + 1]! - r[i + 1]!) + r[i]!) odd = !odd;
  return odd;
}

/** How far (km) a point is from the town with this Census number: 0 in it, and where the Census has no outline. */
export function readTowns(placeBounds: string): (geoid: string, lat: number, lon: number) => number {
  const towns = new Map<string, Ring[]>();
  for (const { is, rings } of shapes(placeBounds)) towns.set(is.GEOID!, rings);
  return (geoid, lat, lon) => {
    const rings = towns.get(geoid);
    if (!rings || liesIn(rings, lat, lon)) return 0;
    const squash = Math.cos((lat * Math.PI) / 180);
    let nearest = Infinity;
    for (const r of rings)
      for (let i = 0; i + 3 < r.length; i += 2) {
        const [ax, ay, dx, dy] = [(r[i]! - lon) * squash, r[i + 1]! - lat, (r[i + 2]! - r[i]!) * squash, r[i + 3]! - r[i + 1]!];
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
      }
    return nearest * 111.2;
  };
}

/**
 * Whether a point in the United States is on dry land: in a county, in no lake, bay or sea of 0.1 km² or more, and to the
 * weather service too: in one of its zones on land and in no marine one. Its shores are drawn more coarsely, so that
 * Nantucket's beaches are the sea, and Lubec's quay in Maine is nowhere.
 *
 * `in`: also whose land it is. Warnings go by county and state, and half of Bristol is in Virginia: 60 m to every side have
 * to be in the state (and the county, "Sullivan County, TN") too.
 */
export function readLand({ countyBounds, zones, marine }: Record<"countyBounds" | "zones" | "marine", string>, dir: string) {
  const counties = new Areas();
  for (const { is, rings } of shapes(countyBounds)) counties.add(rings, `${is.NAMELSAD}, ${is.STUSPS}`);
  const waters = new Areas();
  const ashore = new Areas();
  for (const { is, rings } of shapes(zones)) ashore.add(rings, is.STATE);
  const atSea = new Areas();
  for (const { rings } of shapes(marine)) atSea.add(rings);
  for (const file of getWater(dir)) for (const { is, rings } of shapes(file)) if (/^H20(30|40|41|51|53)$/.test(is.MTFCC!) && Number(is.AWATER) >= 100_000) waters.add(rings);
  // Places are looked up by a rounded point: 60 m to every side have to be out of the zone too.
  const north = 0.06 / 111.2;
  const around = (lat: number, lon: number): [number, number][] => {
    const east = north / Math.cos((lat * Math.PI) / 180);
    return [[lat, lon], [lat + north, lon], [lat - north, lon], [lat, lon + east], [lat, lon - east]];
  };
  return {
    dry: (lat: number, lon: number) => counties.has(lat, lon) && ashore.has(lat, lon) && !waters.has(lat, lon) && !around(lat, lon).some(([y, x]) => atSea.has(y, x)),
    county: (lat: number, lon: number) => counties.at(lat, lon),
    in: (lat: number, lon: number, state: string, county?: string | null) =>
      ashore.at(lat, lon) === state &&
      around(lat, lon).every(([y, x]) => {
        const at = counties.at(y, x);
        return county ? at === county : at === null || at.endsWith(`, ${state}`);
      }),
  };
}
