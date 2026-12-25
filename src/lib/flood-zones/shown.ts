/** The flood zones on the map now, for the layer and the key beside it. Radar starts with this file; the maps and patterns come when somebody zooms in. */

/** What FEMA's flood map says about a spot. */
export const ZONE = {
  /** FEMA has mapped it, and it isn't one of the others. */
  other: 0,
  /** A Special Flood Hazard Area: the zones that start with A and V. */
  high: 1,
  /** Zone X with a levee in its description. */
  levee: 2,
  /** Zone D, and anything else that isn't an answer. */
  unknown: 3,
  /** No digital map. */
  none: 4,
} as const;
export type Zone = (typeof ZONE)[keyof typeof ZONE];

/** Flood zones show from here. FEMA's server has none farther out either. */
export const FLOOD_MIN_ZOOM = 13;

/** How the patterns are colored: for the dark map, the light ones, or photographs of the ground. */
export type Look = "dark" | "light" | "photo";

/** What the key says about the flood zones on the map now. */
export interface FloodView {
  /** Zoomed in far enough for them. */
  close: boolean;
  /** The zones in view, one bit each (ZONE). */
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

/** The key before anything is loaded: zoomed too far out, or on the way. */
export const emptyView = (look: Look, state: Partial<FloodView> = {}): FloodView => ({ close: false, zones: 0, loading: false, failed: "none", far: false, look, ...state });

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
