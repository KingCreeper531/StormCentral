/**
 * The camera of a flat map, north up, before there is a map: where the picture that stands in for the radar map lies
 * (components/map/opening-picture) until the map's own code has started. MapLibre's sums to the last digit, or the
 * picture would move when the map takes over: it opens at this place, this zoom and with these edges.
 */
import { clampPadding, type Padding } from "./padding";

export interface FlatCameraState {
  center: [number, number];
  zoom: number;
  padding: Padding;
}
type Moved = { originalEvent?: unknown };
type Hears = (e: Moved) => void;

const LATEST = 85.051129;
/** A place in parts of the world, from its top left corner. */
export const inWorld = (lng: number, lat: number): [number, number] => [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-LATEST, Math.min(LATEST, lat)) * Math.PI) / 360)) / Math.PI) / 2];
const fromWorld = (x: number, y: number): [number, number] => [x * 360 - 180, (360 / Math.PI) * Math.atan(Math.exp((1 - 2 * y) * Math.PI)) - 90];

export class FlatCamera {
  private readonly ears = new Map<string, Set<Hears>>();
  private at: FlatCameraState;

  constructor(
    private readonly box: HTMLElement,
    at: FlatCameraState,
  ) {
    this.at = { ...at, padding: this.fits(at.padding) };
  }

  private fits = (p: Padding) => clampPadding(p, this.box.clientWidth, this.box.clientHeight);

  on = (type: string, fn: Hears) => {
    this.ears.set(type, (this.ears.get(type) ?? new Set()).add(fn));
  };
  off = (type: string, fn: Hears) => void this.ears.get(type)?.delete(fn);
  private say = (type: string, e: Moved = {}) => [...(this.ears.get(type) ?? [])].forEach((fn) => fn(e));

  getContainer = () => this.box;
  getCenter = () => ({ lng: this.at.center[0], lat: this.at.center[1] });
  getZoom = () => this.at.zoom;
  getPadding = (): Padding => this.at.padding;
  /** It has no style, and never draws: whoever asks for that waits. */
  readonly style = undefined;
  getPitch = () => 0;
  getBearing = () => 0;
  isMoving = () => this.held;
  /** Where all of it stands: what the map opens with. */
  state = (): FlatCameraState => this.at;

  /** What's in view, whatever covers it. */
  getBounds = () => {
    const { clientWidth, clientHeight } = this.box;
    const m = middle(this);
    const at = (x: number, y: number) => moved(this, { x, y }, m).center;
    // Not across the date line and back: like the map's own, one side may lie past 180.
    const span = (x: number) => this.at.center[0] + ((x - m.x) * 360) / (512 * 2 ** this.at.zoom);
    const [north, south] = [at(m.x, 0)[1], at(m.x, clientHeight)[1]];
    return { getWest: () => span(0), getEast: () => span(clientWidth), getNorth: () => north, getSouth: () => south };
  };

  project = (at: { lng: number; lat: number } | [number, number]): { x: number; y: number } => {
    const [lng, lat] = Array.isArray(at) ? at : [at.lng, at.lat];
    const scale = 512 * 2 ** this.at.zoom;
    const [x, y] = inWorld(lng, lat);
    const [cx, cy] = inWorld(...this.at.center);
    const m = middle(this);
    // The nearer way round the world: a place on the other side of the date line is next door.
    const across = x - cx - Math.round(x - cx);
    return { x: m.x + across * scale, y: m.y + (y - cy) * scale };
  };

  /** At once: nothing glides that has hardly been seen. */
  jumpTo = (to: Partial<FlatCameraState>, e: Moved = {}) => {
    this.at = { center: to.center ?? this.at.center, zoom: to.zoom ?? this.at.zoom, padding: to.padding ? { ...to.padding } : this.at.padding };
    this.say("movestart", e);
    this.say("move", e);
    this.say("moveend", e);
  };
  easeTo = (to: Partial<FlatCameraState>) => this.jumpTo(to);
  // As the zoom buttons ask the map.
  zoomIn = (_?: object, e?: Moved) => this.jumpTo({ zoom: bounded(this.at.zoom, 1) }, e);
  zoomOut = (_?: object, e?: Moved) => this.jumpTo({ zoom: bounded(this.at.zoom, -1) }, e);

  panBy = ([x, y]: [number, number], _?: object, e?: Moved) => this.jumpTo(moved(this, { x, y }, { x: 0, y: 0 }), e);

  // ── A finger or the mouse ─────────────────────────────────────────────────

  private held = false;
  grab(e: unknown) {
    if (this.held) return;
    this.held = true;
    this.say("movestart", { originalEvent: e });
  }
  /** What was under a finger at `from` is at `to` now, and `closer` zooms nearer. */
  drag(from: Spot, to: Spot, closer: number, e: unknown) {
    this.at = { ...this.at, ...moved(this, from, to, closer) };
    this.say("move", { originalEvent: e });
  }
  letGo(e: unknown) {
    if (!this.held) return;
    this.held = false;
    this.say("moveend", { originalEvent: e });
  }

  resized() {
    this.say("resize");
  }
}

/** What a gesture has to know of a camera: this one, or the map. */
export interface Seen {
  getContainer(): Box;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getPadding(): Partial<Padding>;
}
export interface Spot {
  x: number;
  y: number;
}
interface Box {
  clientWidth: number;
  clientHeight: number;
}

/** The map has more on both ends; a picture of the whole world, or of a street, isn't what it's for. */
const [WIDEST, CLOSEST] = [3, 14];
/** `by` closer. One that opened beyond an end stays there: closer never takes it farther away, nor the other way round. */
const bounded = (zoom: number, by: number) => (by > 0 ? Math.min(Math.max(CLOSEST, zoom), zoom + by) : Math.max(Math.min(WIDEST, zoom), zoom + by));

/** The middle of what isn't covered, where the centre lies. */
function middle(c: Seen): Spot {
  const { top = 0, right = 0, bottom = 0, left = 0 } = c.getPadding();
  const { clientWidth, clientHeight } = c.getContainer();
  return { x: (left + clientWidth - right) / 2, y: (top + clientHeight - bottom) / 2 };
}

/** The place under a spot. */
export function placeAt(c: Seen, at: Spot): { lat: number; lon: number } {
  const [lon, lat] = moved(c, at, middle(c)).center;
  return { lat, lon };
}

/** The centre and zoom once what was at `from` is at `to`, with the zoom changed by `closer` around it. */
export function moved(c: Seen, from: Spot, to: Spot, closer = 0): Pick<FlatCameraState, "center" | "zoom"> {
  const m = middle(c);
  const zoom = closer ? bounded(c.getZoom(), closer) : c.getZoom();
  const [before, after] = [512 * 2 ** c.getZoom(), 512 * 2 ** zoom];
  const { lng, lat } = c.getCenter();
  const [cx, cy] = inWorld(lng, lat);
  const x = cx + (from.x - m.x) / before - (to.x - m.x) / after;
  const y = cy + (from.y - m.y) / before - (to.y - m.y) / after;
  // Past the date line it's the other side's longitude, as on the map.
  return { center: fromWorld(x - Math.floor(x), Math.max(0, Math.min(1, y))), zoom };
}
