/** The answers of places.ts, which loads this file with the first question. */
import type { Geometry } from "geojson";
import { pointInPolygon } from "../geo";
import { LINES, type Square, squareName } from "./format";
import { BOXES, MISSING } from "./gaps";
import { isListed, loadSquare } from "./load";
import type { AreaAnswer, Gap, StormPlace } from "./places";
import { SHOWN_KINDS } from "./kinds";
import { cellsInside, partsOf, squaresUnder, type Touched, wrapped } from "./shape";
import { COUNTED } from "./squares";

/** A warning needs one or two, seldom four. More is a statewide alert, where a count says little and costs a lot. */
const MOST_FILES = 6;
/** What a wide screen shows at zoom 11, where the signs begin. */
const MOST_IN_VIEW = 12;

const counted = (lat: number, lon: number) => COUNTED.some(([w, s, e, n]) => lon >= w && lon < e && lat >= s && lat < n);
const shown = (place: StormPlace) => SHOWN_KINDS.includes(place.kind);

/** A list counts as missing when more than this share of the people live where it is: a border has a few on either side. */
const ACROSS_THE_BORDER = 0.01;
/** The boxes of gaps.ts along one side of a square. */
const ACROSS = 20;

/** How many of the people inside live in a state without a list, for each list. */
function countMissing({ lat, lon, col, row, people }: Square, inside: Uint8Array, without: Map<Gap, number>) {
  for (const [state, boxes] of Object.entries(BOXES[squareName(lat, lon)] ?? {})) {
    let there = 0;
    for (let i = 0; i < inside.length; i++) {
      if (!inside[i]) continue;
      const box = Math.floor((row[i]! * ACROSS) / LINES) * ACROSS + Math.floor((col[i]! * ACROSS) / LINES);
      if (!boxes || parseInt(boxes[box >> 2]!, 16) & (8 >> (box & 3))) there += people[i]!;
    }
    for (const gap of MISSING[state] ?? []) without.set(gap, (without.get(gap) ?? 0) + there);
  }
}

export async function insideArea(shape: Geometry, signal?: AbortSignal): Promise<AreaAnswer | null> {
  try {
    const parts = partsOf(shape);
    if (!parts) return null;
    const need = new Map<string, Touched>();
    for (const { lat, lon, part, west } of squaresUnder(parts)) {
      // Guam's files, for one, have its schools but nobody living there.
      if (!counted(lat, lon)) return null;
      if (!isListed(lat, lon)) continue;
      const name = squareName(lat, lon);
      const square = need.get(name) ?? { lat, lon, parts: [] };
      square.parts.push({ part, west });
      if (need.set(name, square).size > MOST_FILES) return null;
    }
    const files = await Promise.all([...need.values()].map(async (touched) => ({ touched, square: await loadSquare(touched.lat, touched.lon, signal) })));
    const answer: AreaAnswer = { people: 0, places: [], missing: [] };
    const without = new Map<Gap, number>();
    for (const { touched, square } of files) {
      if (!square) return null;
      const inside = await cellsInside(touched, square);
      for (let i = 0; i < inside.length; i++) if (inside[i]) answer.people += square.people[i]!;
      countMissing(square, inside, without);
      for (const place of square.places)
        if (shown(place) && touched.parts.some(({ part, west }) => pointInPolygon(west + (place.lon - square.lon), place.lat, part.rings))) answer.places.push(place);
    }
    for (const [gap, people] of without) if (people > answer.people * ACROSS_THE_BORDER) answer.missing.push(gap);
    return signal?.aborted ? null : answer;
  } catch {
    // A shape no polygon should have.
    return null;
  }
}

export async function placesIn(view: readonly [number, number, number, number], signal?: AbortSignal): Promise<StormPlace[] | null> {
  const [west, south, , north] = view;
  // Over the date line it may end at -179 or at 181.
  const east = view[2] < west ? view[2] + 360 : view[2];
  if (![west, south, east, north].every(Number.isFinite) || !COUNTED.length) return null;
  // Whole continents: not even worth looking up.
  if ((Math.ceil(east) - Math.floor(west)) * (Math.ceil(north) - Math.floor(south)) > 300) return null;
  const need: { lat: number; lon: number; from: number }[] = [];
  for (let lat = Math.floor(south); lat < north; lat++)
    for (let from = Math.floor(west); from < east; from++) if (isListed(lat, wrapped(from))) need.push({ lat, lon: wrapped(from), from });
  if (need.length > MOST_IN_VIEW) return null;
  const squares = await Promise.all(need.map(({ lat, lon }) => loadSquare(lat, lon, signal)));
  if (signal?.aborted) return null;
  const places: StormPlace[] = [];
  for (const [i, square] of squares.entries()) {
    if (!square) return null;
    const by = need[i]!.from - square.lon;
    for (const place of square.places)
      if (shown(place) && place.lat >= south && place.lat <= north && place.lon + by >= west && place.lon + by <= east) places.push(place);
  }
  return places;
}
