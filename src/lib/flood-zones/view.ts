import type { BBox } from "../geo";
import { xOf, yOf, ZONE, zonesIn, type Look } from "./mask";
import { FLOOD_MIN_ZOOM } from "./zoom";
import type { Square } from "./squares";

/** What the key says about the flood zones on the map now. */
export interface FloodView {
  /** Zoomed in far enough for them. */
  close: boolean;
  /** The zones in view, one bit each (mask.ts ZONE). */
  zones: number;
  loading: boolean;
  /** Squares in view that didn't load: none, some, or all of them. */
  failed: "none" | "some" | "all";
  /** Tilted, the map sees farther than flood zones are loaded for. */
  far: boolean;
  look: Look;
  /** The map is on its way somewhere else: the zones named are those of where it was. */
  moving?: boolean;
}

export const hasZone = (view: FloodView, zone: keyof typeof ZONE) => (view.zones & (1 << ZONE[zone])) !== 0;

/** FEMA has worked out everything in view, and none of it is high risk. With any part left open, that isn't said. */
export const noHighRisk = (view: FloodView) => view.close && !view.moving && !view.loading && view.failed === "none" && !(view.zones & ((1 << ZONE.high) | (1 << ZONE.unknown) | (1 << ZONE.none)));

/** The squares under a view, with the part of each that's in it. */
export function squaresIn(b: BBox): { key: string; west: number; north: number; east: number; south: number }[] {
  const west = xOf(b.west);
  const east = xOf(b.east);
  const north = yOf(Math.min(85, b.north));
  const south = yOf(Math.max(-85, b.south));
  const out = [];
  for (let y = Math.floor(north); y < south; y++) {
    for (let x = Math.floor(west); x < east; x++) {
      out.push({ key: `${x}/${y}`, west: Math.max(0, west - x), north: Math.max(0, north - y), east: Math.min(1, east - x), south: Math.min(1, south - y) });
    }
  }
  return out;
}

/** The key before anything is loaded: zoomed too far out, or on the way. */
export const emptyView = (look: Look, state: Partial<FloodView> = {}): FloodView => ({ close: false, zones: 0, loading: false, failed: "none", far: false, look, ...state });

/** Squares the map never asked for are off in the distance of a tilted map, unless there are no others. */
export function floodView(bounds: BBox, zoom: number, tilted: boolean, get: (key: string) => Square | undefined, look: Look): FloodView {
  if (zoom < FLOOD_MIN_ZOOM) return emptyView(look);
  let zones = 0;
  let ready = 0;
  let loading = 0;
  let failed = 0;
  let unasked = 0;
  for (const s of squaresIn(bounds)) {
    const square = get(s.key);
    if (square?.cells) {
      ready++;
      zones |= zonesIn(square.cells, s.west, s.north, s.east, s.south);
    } else if (square?.state === "failed" || square?.blank.size) failed++;
    else if (square) loading++;
    else unasked++;
  }
  const any = ready + failed > 0;
  return { close: true, zones, loading: loading > 0 || !any, failed: !failed ? "none" : ready + loading ? "some" : "all", far: tilted && any && !loading && unasked > 0, look };
}

const same = (a: FloodView | null, b: FloodView | null) => a === b || (!!a && !!b && a.close === b.close && a.zones === b.zones && a.loading === b.loading && a.failed === b.failed && a.far === b.far && a.look === b.look && !a.moving === !b.moving);

let current: FloodView | null = null;
const listeners = new Set<() => void>();
/** Set by the layer on the map, read by the key beside it. Null while there's no such layer. */
export function setFloodView(view: FloodView | null) {
  if (same(current, view)) return;
  current = view;
  for (const l of listeners) l();
}
export const getFloodView = () => current;
export function onFloodView(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
