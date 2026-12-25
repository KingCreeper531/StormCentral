/**
 * On which bank a place at a river is. A warning is for a point, and rivers are the borders of counties and states: a gauge
 * lies on one within 120 m of it one time in ten, in the state across the river, or where the weather service warns boats.
 */
import { Areas } from "./land";
import { shapes } from "./sources";

/**
 * So far to every side the ground has to be the same county's. The app rounds a point to some 70 m before it asks; with
 * more room it isn't put on a sliver that an old bend of the river left on the other bank. The last is for islands.
 */
const ROOMS_KM = [0.3, 0.1, 0.03];
const SIDES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
const KM = 111.2;
const moved = (lat: number, lon: number, km: number, way: number): [number, number] => [lat + (km / KM) * Math.cos(way), lon + ((km / KM) * Math.sin(way)) / Math.cos((lat * Math.PI) / 180)];

export function readBanks({ countyBounds, zones, marine }: Record<"countyBounds" | "zones" | "marine", string>) {
  const counties = new Areas();
  for (const { is, rings } of shapes(countyBounds)) counties.add(rings, `${is.NAMELSAD}, ${is.STUSPS}`);
  const ashore = new Areas();
  for (const { is, rings } of shapes(zones)) ashore.add(rings, is.STATE);
  const atSea = new Areas();
  for (const { rings } of shapes(marine)) atSea.add(rings);
  const good = (lat: number, lon: number, state: string, county: string | null, room: number) => {
    const at = counties.at(lat, lon);
    if (!at?.endsWith(`, ${state}`) || (county && at !== county)) return false;
    return [[lat, lon] as [number, number], ...SIDES.map((way) => moved(lat, lon, room, way))].every(([y, x]) => counties.at(y, x) === at && ashore.at(y, x) === state && !atSea.has(y, x));
  };
  function nearest(lat: number, lon: number, state: string, county: string | null, most: number, room: number): { lat: number; lon: number; km: number } | null {
    if (good(lat, lon, state, county, room)) return { lat, lon, km: 0 };
    for (let km = 0.05; km <= most; km += 0.05)
      for (let i = 0; i < 24; i++) {
        const [y, x] = moved(lat, lon, km, (i * Math.PI) / 12);
        if (good(y, x, state, county, room)) return { lat: y, lon: x, km };
      }
    return null;
  }
  return {
    county: (lat: number, lon: number) => counties.at(lat, lon),
    /**
     * The nearest point in this state, on land and clear of every border: in `county` where the place's town is, if that
     * is right across; else in the county it's in. Null where there is none: in Canada, or far out on the water.
     */
    onLand(lat: number, lon: number, state: string, county: string | null, most = 3) {
      const own = counties.at(lat, lon);
      const mine = own?.endsWith(`, ${state}`) ? own : null;
      // Another county of the state only when there is no room in these.
      for (const [where, far] of [[county, 1.2], [mine, 1.2], [null, most]] as const) {
        if (where === null && far !== most) continue;
        for (const room of where ? ROOMS_KM.slice(0, 2) : ROOMS_KM) {
          const to = nearest(lat, lon, state, where, far, room);
          if (to) return to;
        }
      }
      return null;
    },
  };
}
