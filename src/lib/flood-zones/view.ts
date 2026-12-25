import { ZONE, type Look } from "./basics";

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
