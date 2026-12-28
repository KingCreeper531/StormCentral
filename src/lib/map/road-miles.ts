import type { Feature, FeatureCollection, Point, Position } from "geojson";
import { distanceToGeometryKm, type PolygonalGeometry } from "../geo";
import { US_STATES } from "../us-states";
import squares from "./exit-squares.json";
import states from "./mile-states.json";
import roadStates from "./road-states.json";

/**
 * The exits of the interstates, and the stretch of one that an open warning names ("Interstate 35 between mile markers
 * 120 and 135"). Both files come from scripts/make-exits.py, which also says where the miles are sure.
 */

const SQUARE = 5;
const known = new Set<string>(squares);
/** The squares of exits a view touches; none for one so wide that exits don't show. */
export function exitSquares([west, south, east, north]: readonly [number, number, number, number]): string[] {
  const out: string[] = [];
  if (east - west > 2 * SQUARE || north - south > 2 * SQUARE) return out;
  for (let x = Math.floor(west / SQUARE); x <= Math.floor(east / SQUARE); x++)
    for (let y = Math.floor(south / SQUARE); y <= Math.floor(north / SQUARE); y++) if (known.has(`${x * SQUARE}_${y * SQUARE}`)) out.push(`${x * SQUARE}_${y * SQUARE}`);
  return out;
}
export const exitsUrl = (square: string) => `/names/1/exits/${square}.json`;
export const milesUrl = (state: string) => `/names/1/miles/${state}.json`;

/** Each number is what it adds to the one before. */
const undo = (steps: readonly number[], per: number) => {
  let sum = 0;
  return steps.map((s) => (sum += s) / per);
};

export interface ExitFile {
  lon: number[];
  lat: number[];
  exit: string[];
}
export function exitFeatures(files: readonly ExitFile[]): FeatureCollection<Point> {
  const features = files.flatMap((f): Feature<Point>[] => {
    const [lon, lat] = [undo(f.lon, 1e4), undo(f.lat, 1e4)];
    return f.exit.map((exit, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon[i]!, lat[i]!] }, properties: { exit } }));
  });
  return { type: "FeatureCollection", features };
}

/** Of a road, as a warning names it. `state`: its two letters, where the text says which. */
export interface Stretch {
  road: string;
  state: string | null;
  from: number;
  to: number;
}

const WHERE = String.raw`(?:(?:between|from)\s+(?:mile\s?markers?|mileposts?|exits)\s+\d+\s+(?:and|to)\s+\d+|near\s+(?:mile\s?marker|milepost|exit)\s+\d+)`;
const ROAD = new RegExp(String.raw`\b(?:([A-Z]{2})\s+)?(?:Interstate\s+|I-)(H-?\d|\d+[EWNS]?)(?:\s+in\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?))?\s+(${WHERE}(?:,?\s+and\s+${WHERE})*)`, "gi");
const codeOf = new Map(Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code]));

/** The stretches of interstates in a warning's text. An exit's number is its mile where miles are known at all. */
export function namedStretches(text: string): Stretch[] {
  const out = new Map<string, Stretch>();
  for (const [, code, road, name, where] of text.matchAll(ROAD)) {
    const state = name ? codeOf.get(name.replace(/\s+/g, " ").toLowerCase()) : code && US_STATES[code] ? code : null;
    if (state === undefined) continue;
    for (const [, a, b, near] of where!.matchAll(/(\d+)\s+(?:and|to)\s+(\d+)|near\D+(\d+)/gi)) {
      const [from, to] = near ? [Number(near) - 0.5, Number(near) + 0.5] : [Math.min(Number(a), Number(b)), Math.max(Number(a), Number(b))];
      const s = { road: road!.toUpperCase().replace(/^H-?/, "H-"), state, from, to };
      out.set(Object.values(s).join(), s);
    }
  }
  return [...out.values()];
}

/** Of a state's interstates: lines, each as longitudes, latitudes and the mile at each point. */
export type MilesFile = Record<string, [lon: number[], lat: number[], mile: number[]][]>;

/** What of a road may miss or be there twice, in miles: signs and our reckoning differ by about one. */
const SLACK = 1.2;
/** A stretch further from the warned area than this isn't what the warning means: there the signs count otherwise than the exits. */
const BESIDE_KM = 4;

/** The part of a state's road between two miles, or null where that isn't sure: all of it has to be known, once, and lie in the warned area. */
export function stretchIn(file: MilesFile, { road, from, to }: Stretch, area: PolygonalGeometry): Position[][] | null {
  const beside = ([lon, lat]: Position) => distanceToGeometryKm(area, { lat: lat!, lon: lon! }) <= BESIDE_KM;
  const lines: { points: Position[]; miles: number }[] = [];
  for (const [lons, lats, marks] of file[road] ?? []) {
    const [lon, lat, mile] = [undo(lons, 1e4), undo(lats, 1e4), undo(marks, 100)];
    let line: (typeof lines)[number] | null = null;
    for (let i = 1; i < mile.length; i++) {
      const [a, b] = [mile[i - 1]!, mile[i]!];
      const at = (m: number): Position => {
        const t = a === b ? 0 : (m - a) / (b - a);
        return [lon[i - 1]! + (lon[i]! - lon[i - 1]!) * t, lat[i - 1]! + (lat[i]! - lat[i - 1]!) * t];
      };
      const [low, high] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
      if (low >= high) {
        line = null;
        continue;
      }
      if (!line) lines.push((line = { points: [at(a < b ? low : high)], miles: 0 }));
      line.points.push(at(a < b ? high : low));
      line.miles += high - low;
    }
  }
  // A road can have the same miles again far away: Interstate 49 in Arkansas is built from both ends.
  const here = lines.filter((l) => l.points.some(beside));
  if (!here.length || Math.abs(here.reduce((n, l) => n + l.miles, 0) - (to - from)) > Math.min(SLACK, (to - from) / 2)) return null;
  return here.every((l) => l.points.every(beside)) ? here.map((l) => l.points) : null;
}

const withMiles = new Set<string>(states);
const runsIn = new Map<string, string>(Object.entries(roadStates));
/**
 * The state a stretch is in: the one the text names, the only one the warning is for, or the only one of those the road
 * runs through (Interstate 29 in a warning for Kansas and Missouri). Where it runs through two of them, it could be in
 * either, and one's miles may be unknown to us: nobody guesses, least of all the neighbor's miles. Null also for a
 * state without any known miles.
 */
export function stateOf(s: Stretch, warned: readonly string[]): string | null {
  const through = runsIn.get(s.road)?.split(" ") ?? [];
  const possible = warned.length > 1 ? warned.filter((w) => through.includes(w)) : warned;
  const state = s.state ?? (possible.length === 1 ? possible[0]! : null);
  return state && withMiles.has(state) ? state : null;
}

/** The states an official warning is for: by its bulletin's codes ("OKC005-029-", "LAC103-117-MSC109-") and its list of areas ("Atoka, OK; Coal, OK"). */
export const warnedStates = (areaDesc: string, text: string): string[] =>
  [...new Set([...[...text.matchAll(/(?<![A-Z])([A-Z]{2})C(?=\d{3}[->])/g)], ...[...areaDesc.matchAll(/,\s*([A-Z]{2})(?=\s*(?:;|$))/g)]].map((m) => m[1]!))].filter((s) => US_STATES[s]);
