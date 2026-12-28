import { HttpError } from "../api/http";
import type { BBox, LatLon } from "../geo";
import { IS_STATIC_BUNDLE, PUBLIC_APP_URL } from "../platform";
import { SQUARE, squaresNear, unpack, type Packed, type PastTornado } from "./format";
import { lengths, nearestOn, plane } from "./line";

export const NEAR_KM = 40;
/** Where the well-known ones lie. */
export const KNOWN_FILE = "known";

/** The installed apps don't carry the files (scripts/build-native): there they come from the web app's address. */
const FROM = IS_STATIC_BUNDLE ? [PUBLIC_APP_URL] : ["", PUBLIC_APP_URL];

const loaded = new Map<string, Promise<unknown>>();

/** A file that doesn't come is an error, never "none": nobody may read that no tornado came near because a file is missing. */
function get<T>(name: string): Promise<T> {
  let p = loaded.get(name) as Promise<T> | undefined;
  if (!p) {
    p = (async () => {
      let res: Response | undefined;
      for (const from of FROM) {
        res = await fetch(`${from}/tornadoes/${name}.json`, { signal: AbortSignal.timeout(20_000) });
        if (res.ok) return (await res.json()) as T;
        if (res.status !== 404) break;
      }
      throw new HttpError(`${res!.status} for the past tornadoes`, res!.status);
    })();
    loaded.set(name, p);
    p.catch(() => loaded.delete(name));
  }
  return p;
}
/** One square's tornadoes: none only when the list of squares says that it has none. */
const file = async (name: string): Promise<Packed[]> => ((await get<string[]>("squares")).includes(name) ? get<Packed[]>(name) : []);

export interface NearTornado {
  tornado: PastTornado;
  /** From the place to the nearest of its path, or of the straight line between the official start and end. */
  km: number;
  file: string;
}

/** How near a tornado came to a place, km. */
export function howNear(x: PastTornado, place: LatLon): number {
  const { to } = plane(place);
  const line = (x.path ?? [x.start, x.end]).map(to);
  return nearestOn(line, lengths(line), [0, 0]).off / 1000;
}

/** The tornadoes since 2008 that came within `km` of a place, the newest first. */
export async function tornadoesNear(place: LatLon, km = NEAR_KM): Promise<NearTornado[]> {
  const names = squaresNear(place, km);
  const lists = await Promise.all(names.map(file));
  const out = new Map<number, NearTornado>();
  lists.forEach((list, i) => {
    for (const p of list) {
      if (out.has(p.i)) continue;
      const tornado = unpack(p);
      const d = howNear(tornado, place);
      if (d <= km) out.set(p.i, { tornado, km: d, file: names[i]! });
    }
  });
  return [...out.values()].sort((a, b) => b.tornado.d[0] - a.tornado.d[0]);
}

/** The map may show so many degrees from south to north at most: farther out they'd cover it. */
export const MOST_VIEW = 2.5;
export const closeEnough = (b: BBox) => b.north - b.south <= MOST_VIEW && b.east - b.west <= 2 * MOST_VIEW;

/** The tornadoes since 2008 whose path, or the straight line between its official ends, crosses a view: the strongest first, then the newest. */
export async function tornadoesIn(b: BBox): Promise<Omit<NearTornado, "km">[]> {
  const low = (v: number) => Math.floor(v / SQUARE) * SQUARE;
  const names: string[] = [];
  for (let y = low(b.south); y <= b.north; y += SQUARE) for (let x = low(b.west); x <= b.east; x += SQUARE) names.push(`${y}_${x}`);
  const lists = await Promise.all(names.map(file));
  const out = new Map<number, Omit<NearTornado, "km">>();
  lists.forEach((list, i) => {
    for (const p of list) {
      if (out.has(p.i)) continue;
      const tornado = unpack(p);
      if (crosses(tornado.path ?? [tornado.start, tornado.end], b)) out.set(p.i, { tornado, file: names[i]! });
    }
  });
  return [...out.values()].sort((a, c) => c.tornado.r - a.tornado.r || c.tornado.d[0] - a.tornado.d[0]);
}

export const nearestFirst = (list: readonly Omit<NearTornado, "km">[], place: LatLon): NearTornado[] => list.map((n) => ({ ...n, km: howNear(n.tornado, place) })).sort((a, b) => a.km - b.km);

/** Whether a line has any part of it in a box (Liang and Barsky). */
export function crosses(line: readonly LatLon[], b: BBox): boolean {
  return line.some((p, i) => {
    const q = line[i + 1] ?? p;
    let [from, to] = [0, 1];
    for (const [d, a, low, high] of [[q.lon - p.lon, p.lon, b.west, b.east], [q.lat - p.lat, p.lat, b.south, b.north]] as const) {
      if (d === 0) {
        if (a < low || a > high) return false;
        continue;
      }
      const [s, e] = [(low - a) / d, (high - a) / d].sort((x, y) => x - y) as [number, number];
      from = Math.max(from, s);
      to = Math.min(to, e);
    }
    return from <= to;
  });
}

/** One tornado out of its file; null when it isn't in there. */
export async function oneTornado(name: string, id: number): Promise<PastTornado | null> {
  if (!/^(known|-?\d{1,2}_-?\d{1,3})$/.test(name)) return null;
  const found = (await (name === KNOWN_FILE ? get<Packed[]>(name) : file(name))).find((p) => p.i === id);
  return found ? unpack(found) : null;
}

export const knownTornadoes = async () => (await get<Packed[]>(KNOWN_FILE)).map(unpack);
