/**
 * Whether a place is in the 48 contiguous states (and DC), to about half a kilometre at the borders and with four
 * kilometres of water at the coasts (us-outline-exact.ts).
 *
 * A grid of eighths of a degree (us-grid-data.ts) says it for nearly every place: only a cell that lies on one side as a
 * whole has an answer there. For the others, along the borders and just off the coasts, the outline is needed, five
 * times as large: it loads the first time one of them is asked about. Until then the answer is null, "don't know", and
 * whoever asks takes the careful side: a place that may be in the US is asked for there, one that may be a neighbour's too.
 */
import { US_GRID } from "./us-grid-data";
import { untilThere } from "./until-there";

export const SOUTH = 24;
export const WEST = -126;
const NORTH = 50;
const EAST = -66;
/** Cells to a degree: a power of two, so that no place is rounded over a cell's edge. */
export const PER_DEGREE = 8;
/** The longest run in one character. */
export const LONGEST = 30;

/** 0: outside, 1: inside, 2: the outline decides. One line of the grid for each row from the south, one character for each run of cells from the west; what's missing at a line's end is outside. */
function cell(lat: number, lon: number): number {
  const row = US_GRID[Math.floor((lat - SOUTH) * PER_DEGREE)] ?? "";
  let left = Math.floor((lon - WEST) * PER_DEGREE);
  for (let i = 0; i < row.length; i++) {
    const run = row.charCodeAt(i) - 35;
    left -= (run % LONGEST) + 1;
    if (left < 0) return Math.floor(run / LONGEST);
  }
  return 0;
}

type Exact = (lat: number, lon: number) => boolean;
let exact: Exact | null = null;
let coming: Promise<void> | null = null;
/** When it was first asked for. */
let since = 0;
const told = new Set<() => void>();

/** For code that has the outline with it (the phone's background runner, the forecast record): everything is known from the start. */
export function haveOutline(inside: Exact): void {
  exact = inside;
  told.forEach((tell) => tell());
}

const load = untilThere(() => import("./us-outline-exact"));
/** Gets the outline. A file that doesn't come is asked for again until it's there. */
export function loadOutline(): Promise<void> {
  if (!coming) {
    since = Date.now();
    coming = load().then((m) => haveOutline(m.insideOutline));
  }
  return coming;
}

/** Calls `tell` when the outline is there. */
export function onOutline(tell: () => void): () => void {
  told.add(tell);
  return () => void told.delete(tell);
}
export const outlineIsHere = (): boolean => exact !== null;

/** Whether a place is in the 48 states; null when only the outline can tell and it isn't here yet. It's on its way then. */
export function in48(lat: number, lon: number): boolean | null {
  if (!(lat > SOUTH && lat < NORTH && lon > WEST && lon < EAST)) return false;
  const known = cell(lat, lon);
  if (known < 2) return known === 1;
  if (exact) return exact(lat, lon);
  void loadOutline();
  return null;
}

/** Nothing waits for the outline once it has been on its way for this long. */
const PATIENCE_MS = 1500;

/** The same, once it's known. A place whose outline doesn't come in time counts as in the states: it's asked for there. */
export async function knownIn48(lat: number, lon: number): Promise<boolean> {
  const known = in48(lat, lon);
  if (known !== null) return known;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const left = Math.min(PATIENCE_MS, Math.max(0, since + PATIENCE_MS - Date.now()));
  await Promise.race([loadOutline(), new Promise((r) => (timer = setTimeout(r, left)))]);
  clearTimeout(timer);
  return in48(lat, lon) ?? true;
}
