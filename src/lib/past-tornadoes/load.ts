import { HttpError } from "../api/http";
import type { LatLon } from "../geo";
import { IS_STATIC_BUNDLE, PUBLIC_APP_URL } from "../platform";
import { squaresNear, unpack, type Packed, type PastTornado } from "./format";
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

/** One tornado out of its file; null when it isn't in there. */
export async function oneTornado(name: string, id: number): Promise<PastTornado | null> {
  if (!/^(known|-?\d{1,2}_-?\d{1,3})$/.test(name)) return null;
  const found = (await (name === KNOWN_FILE ? get<Packed[]>(name) : file(name))).find((p) => p.i === id);
  return found ? unpack(found) : null;
}

export const knownTornadoes = async () => (await get<Packed[]>(KNOWN_FILE)).map(unpack);
