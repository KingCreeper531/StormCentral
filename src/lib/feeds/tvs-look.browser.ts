import { haversineKm, type LatLon } from "../geo";
import { PUBLIC_APP_URL } from "../platform";
import type { StormCell, StormCellsResponse } from "./storm-cells";
import { trueNow } from "./true-time";
import { upstreamJson } from "./upstream";

/*
 * "#tvs-look" in an app that makes the storm list itself (package.json, "imports"): it asks our server which triangles
 * are small, and only when there is one. NOAA's file is read there, never on a phone.
 */

/** What our server answers to /api/storm-cells?small: the ids and places, and when its list was made. */
export interface SmallOnes {
  small: [id: string, lat: number, lon: number][];
  updated: string;
}
/** The storm list doesn't wait longer than this. Without an answer every triangle is as large as ever. */
const WAIT_MS = 3_000;
const OLD_MS = 5 * 60_000;
/** The radar gives a storm's name to another one now and then. In that time none goes farther than this. */
const SAME_KM = 30;
export const sameStorm = (a: LatLon, b: LatLon) => haversineKm(a, b) <= SAME_KM;

export async function askedLook(cells: StormCell[]): Promise<StormCell[]> {
  if (!cells.some((c) => c.tvs === "TVS")) return cells;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), WAIT_MS)));
  const said = await Promise.race([upstreamJson<Partial<SmallOnes> | null>(`${PUBLIC_APP_URL}/api/storm-cells?small`, { timeoutMs: WAIT_MS, mayPass: () => false }).catch(() => null), late]).finally(() => clearTimeout(timer));
  // A server that doesn't know the question yet answers with its whole list.
  if (!Array.isArray(said?.small) || !(trueNow() - Date.parse(said.updated ?? "") <= OLD_MS)) return cells;
  const small = said.small.filter(Array.isArray);
  return cells.map((c) => (c.tvs === "TVS" && small.some(([id, lat, lon]) => id === c.id && sameStorm({ lat, lon }, c)) ? { ...c, small: true as const } : c));
}
export const withLook = askedLook;
/** The list has it already. */
export const looked = (list: StormCellsResponse) => list;
