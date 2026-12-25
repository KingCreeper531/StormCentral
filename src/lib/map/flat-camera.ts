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

  /** The middle of what isn't covered, where the centre lies. */
  private middle(): { x: number; y: number } {
    const { top, right, bottom, left } = this.at.padding;
    return { x: (left + this.box.clientWidth - right) / 2, y: (top + this.box.clientHeight - bottom) / 2 };
  }

  project = (at: { lng: number; lat: number } | [number, number]): { x: number; y: number } => {
    const [lng, lat] = Array.isArray(at) ? at : [at.lng, at.lat];
    const scale = 512 * 2 ** this.at.zoom;
    const [x, y] = inWorld(lng, lat);
    const [cx, cy] = inWorld(...this.at.center);
    const m = this.middle();
    return { x: m.x + (x - cx) * scale, y: m.y + (y - cy) * scale };
  };

  /** At once: nothing glides that has hardly been seen. */
  jumpTo = (to: Partial<FlatCameraState>, e: Moved = {}) => {
    this.at = { center: to.center ?? this.at.center, zoom: to.zoom ?? this.at.zoom, padding: to.padding ? { ...to.padding } : this.at.padding };
    this.say("movestart", e);
    this.say("move", e);
    this.say("moveend", e);
  };
  easeTo = (to: Partial<FlatCameraState>) => this.jumpTo(to);

  // ── A finger or the mouse ─────────────────────────────────────────────────

  private held = false;
  grab(e: unknown) {
    if (this.held) return;
    this.held = true;
    this.say("movestart", { originalEvent: e });
  }
  /** The map follows by so many px. */
  drag(dx: number, dy: number, e: unknown) {
    this.at = { ...this.at, center: panned(this.at, dx, dy) };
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

/** The centre once the map has followed a finger by so many px. */
export function panned({ center, zoom }: Pick<FlatCameraState, "center" | "zoom">, dx: number, dy: number): [number, number] {
  const scale = 512 * 2 ** zoom;
  const [x, y] = inWorld(...center);
  const to = x - dx / scale;
  // Past the date line it's the other side's longitude, as on the map.
  return fromWorld(to - Math.floor(to), Math.max(0, Math.min(1, y - dy / scale)));
}
