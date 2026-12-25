/** What the flood layer on the map tells its key. */
import { ZONE, type Look } from "./mask";
import type { FloodView } from "./view";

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
