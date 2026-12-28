/**
 * The order of the layers on 3D terrain. MapLibre paints everything that lies flat into a picture for each tile of the
 * ground, and begins another set of pictures each time a name or a sign lies between two flat layers. We had four of
 * them: map and radar, warnings, storm tracks, one's own drawings. Here everything flat comes together under the first name.
 *
 * A warning keeps what it covers: while there is one in view, its lines stay over the signs they lie over without
 * terrain. That is a second set, and only where such signs are shown; far out and without a warning there is one.
 * Pure; components/map/layers/terrain-3d-layer.tsx moves the layers, and puts them back.
 */
import { SLOTS } from "./dress";

export interface Lying {
  id: string;
  type: string;
}

/** What MapLibre paints into the ground's pictures. */
const FLAT = new Set(["background", "fill", "line", "raster", "hillshade", "color-relief"]);
/** What stands up finds its own place (buildings3dBefore), and our own drawing code is where it belongs. */
const NOT_OURS = new Set(["fill-extrusion", "custom"]);
/** Warnings' areas and lines, here and in broadcast mode's picture. */
const WARNING = /^(warn|air-(other|lead))(-|$)/;

const isSlot = (l: Lying) => l.id.startsWith("slot-");
const lies = (l: Lying) => FLAT.has(l.type);

/** The layers as they'd lie without terrain: those from before stay where they were, new ones come where they were put. */
export function homeOrder(before: readonly Lying[], now: readonly Lying[]): Lying[] {
  const here = new Set(now.map((l) => l.id));
  const known = new Set(before.map((l) => l.id));
  const home = before.filter((l) => here.has(l.id));
  // From the top down: what a new one was put under has its place by then.
  for (let i = now.length - 1; i >= 0; i--) {
    const l = now[i]!;
    if (known.has(l.id) || NOT_OURS.has(l.type)) continue;
    const next = now.slice(i + 1).find((n) => !NOT_OURS.has(n.type));
    const at = next ? home.findIndex((h) => h.id === next.id) : -1;
    home.splice(at < 0 ? home.length : at, 0, l);
  }
  return home;
}

/** How they lie on terrain. `warned`: a warning is in view. */
export function groundOrder(home: readonly Lying[], warned: boolean): Lying[] {
  const middle = home.findIndex((l) => l.id === SLOTS.warnings);
  if (middle < 0) return [...home];
  const [low, high] = [home.slice(0, middle), home.slice(middle + 1)];
  const wins = (l: Lying) => warned && lies(l) && WARNING.test(l.id);
  const goesDown = (l: Lying) => lies(l) && !isSlot(l) && !wins(l);
  const standing = low.filter((l) => !lies(l));
  return [
    ...low.filter((l) => lies(l) && !wins(l)),
    ...(warned ? standing.filter((l) => !WARNING.test(l.id)) : []),
    ...low.filter(wins),
    home[middle]!,
    ...high.filter(goesDown),
    // A warning's own words stay over it.
    ...(warned ? standing.filter((l) => WARNING.test(l.id)) : standing),
    ...high.filter((l) => !goesDown(l)),
  ];
}

/** The fewest moves from one order to the other, each under the layer it names; from the top down. */
export function moves(now: readonly Lying[], wanted: readonly Lying[]): { id: string; before: string | undefined }[] {
  const at = new Map(now.map((l, i) => [l.id, i]));
  const places = wanted.map((l) => at.get(l.id)!);
  // The longest run that is in order already stays.
  const [length, prev] = [places.map(() => 1), places.map(() => -1)];
  let last = 0;
  for (let i = 0; i < places.length; i++) {
    for (let j = 0; j < i; j++) if (places[j]! < places[i]! && length[j]! >= length[i]!) [length[i], prev[i]] = [length[j]! + 1, j];
    if (length[i]! > length[last]!) last = i;
  }
  const stays = new Set<number>();
  for (let i = last; i >= 0; i = prev[i]!) stays.add(i);
  return wanted.flatMap((l, i) => (stays.has(i) ? [] : [{ id: l.id, before: wanted[i + 1]?.id }])).reverse();
}

/** How many sets of pictures MapLibre paints for these: one for each run of flat layers. */
export function groundSets(shown: readonly Lying[]): number {
  return shown.filter((l, i) => lies(l) && !(i > 0 && lies(shown[i - 1]!))).length;
}
