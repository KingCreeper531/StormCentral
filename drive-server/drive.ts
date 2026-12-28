/** One drive: the way around what's closed in winter, and the weather on it for each time of leaving. */
import zoneOf from "@photostructure/tz-lookup";
import type { Run } from "../forecast-server/store";
import { DEPARTURES, type DriveAnswer } from "../src/lib/drive/answer";
import { isAbroad } from "../src/lib/drive/abroad";
import { type Closure, closedOn, CLOSURES, NEAR_KM } from "../src/lib/drive/closures";
import { BORDERS } from "../src/lib/us-outline-exact";
import type { Roads, Way } from "./roads";
import { weatherAt } from "./weather";

const HOUR = 3_600_000;
/** A place on the way for each ten minutes. */
const EVERY_S = 600;
/** Longer than anybody drives in a day; and across the country takes this server two seconds. */
const LONGEST_S = 16 * 3600;

export interface Question {
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  /** Epoch ms. */
  leave: number;
}

/** The edges of each closure, found once. */
export const closedEdges = (roads: Roads, closures: readonly Closure[] = CLOSURES) =>
  closures.map((c) => ({ closure: c, edges: new Set(c.at.flatMap(([lat, lon]) => roads.edgesNear(lat, lon, NEAR_KM, c.refs))) }));

/** The roads of Canada and Mexico in the file, found once (a second's work): nobody warns there, and a trip in the US crosses no border. */
export const edgesAbroad = (roads: Roads) => roads.edgesWhere(BORDERS, isAbroad);

/** Which points of a line stand for it: the first, one each ten minutes, and the last. */
export function placesOn(line: Way["line"], every = EVERY_S): number[] {
  const out: number[] = [];
  let next = 0;
  line.forEach(([, , s], i) => {
    if (s < next) return;
    out.push(i);
    next = s + every;
  });
  if (out.at(-1) !== line.length - 1) out.push(line.length - 1);
  return out;
}

/** A long straight has no corners: points are put in, so that none is further than `every` from the next. */
export function filled(line: Way["line"], every = EVERY_S / 2): Way["line"] {
  const out: Way["line"] = [];
  line.forEach((q, i) => {
    const p = line[i - 1];
    const n = p ? Math.ceil((q[2] - p[2]) / every) : 1;
    for (let k = 1; p && k < n; k++) out.push(p.map((v, j) => v + ((q[j]! - v) * k) / n) as Way["line"][number]);
    out.push(q);
  });
  return out;
}

export async function drive(q: Question, roads: Roads, closed: ReturnType<typeof closedEdges>, abroad: ReadonlySet<number>, runs: readonly Run[]): Promise<DriveAnswer | "too long" | null> {
  // By the day of leaving and the next: a pass may close in between.
  const shut = closed.filter(({ closure }) => closedOn(closure, q.leave) || closedOn(closure, q.leave + 24 * HOUR));
  const edges = new Set([...abroad, ...shut.flatMap((c) => [...c.edges])]);
  const way = roads.way(q.from, q.to, edges);
  if (!way) return null;
  if (way.seconds > LONGEST_S) return "too long";
  // What the quickest way would be in summer, to say what this one goes around.
  const summer = edges.size > abroad.size ? roads.way(q.from, q.to, abroad) : null;
  const around = summer && summer.seconds < way.seconds - 60 ? shut.filter(({ closure }) => summer.line.some(([lat, lon]) => closure.at.some(([a, b]) => Math.abs(a - lat) < 0.03 && Math.abs(b - lon) < 0.04))).map(({ closure }) => closure.name) : [];
  const line = filled(way.line);
  const at = placesOn(line);
  const spots = at.map((i) => [line[i]![0], line[i]![1]] as const);
  let weather: DriveAnswer["weather"] = null;
  if (runs.length) {
    const w = await weatherAt(runs, spots);
    const arrives = (place: number) => q.leave + line[at[place]!]![2] * 1000;
    weather = {
      run: Math.max(...runs.map((r) => r.info.began)),
      kinds: Array.from({ length: DEPARTURES }, (_, d) => at.map((_, k) => w.kinds(k, arrives(k) + d * HOUR))),
      temp: at.map((_, k) => w.temp(k, arrives(k))),
    };
  }
  return { seconds: way.seconds, km: way.km, roads: way.roads, off: way.off, line: line.map(([a, b, s, km]) => [+a.toFixed(4), +b.toFixed(4), Math.round(s), +km.toFixed(2)]), around, places: at.map((i) => ({ at: i, zone: zoneOf(line[i]![0], line[i]![1]) })), weather };
}
