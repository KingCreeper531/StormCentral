/**
 * Opens a map on the warning that covers the place (lib/map-framing works out the view), once for each warning, and
 * only while nobody has touched the map. After that the map is the person's: a warning's updates, new storm data and
 * a changed layout move nothing. When the warning is over, a map still on its view goes back to the wide one. components/map/layers/use-warning-frame ties it to React.
 */
import { geometryContains, haversineKm, type LatLon, type PolygonalGeometry } from "./geo";
import { clampPadding } from "./map/padding";
import { isSameWarning, warningFrame, type MapFrame } from "./map-framing";
import type { Insets } from "./map-labels";
import type { StormMark } from "./map-marks";

/** What the framer needs of a map (MapLibre's), so it can be tested without one. */
export interface FramedMap {
  on(type: string, fn: (e: { originalEvent?: unknown }) => void): unknown;
  off(type: string, fn: (e: { originalEvent?: unknown }) => void): unknown;
  getContainer(): { clientWidth: number; clientHeight: number };
  getCenter(): { lat: number; lng: number };
  getZoom(): number;
  getPadding(): Partial<Insets>;
  jumpTo(o: Camera): unknown;
  easeTo(o: Camera & { duration: number }): unknown;
}
interface Camera {
  center: [number, number];
  zoom: number;
  padding: Insets;
}

export interface FramerInput {
  /** The warning over the place, or null when there's none. */
  alert: { id: string; references?: readonly string[]; geometry: PolygonalGeometry | null } | null;
  place: LatLon;
  /** The place is the person's own position, which moves along with them. */
  travelling?: boolean;
  marks: readonly StormMark[];
  now: number;
  padding: Partial<Insets>;
  /** The zoom the map opens at without a warning; "Wide view" goes back there. */
  openingZoom: number;
  /** Off while something else has the map (an opened link, a selection): the warning counts as shown. */
  enabled: boolean;
}

/** On screen: the warning's view, the wide one, or wherever the person took the map. */
export type FramedView = "warning" | "wide" | null;

/** The layout around a map settles in this time after it opens: the view follows it until then. */
const SETTLE_MS = 1500;
/** Storm data can come later than the warning; its arrows may still refine the view, once. */
const MARKS_MS = 10_000;
const EASE_MS = 700;
/** A map that came on screen this short a time ago has shown nothing yet to glide from: it opens on the warning. */
const OPENING_MS = 500;
/** Further than this the map goes straight there instead of flying over the country. */
const GLIDE_KM = 150;
/** Following someone on the road, the place moves by steps shorter than this (location-follower): not another place. */
const STEP_KM = 25;

/** Events only a person causes. Buttons of our own that zoom or move the map call `touched()`. */
const TOUCHES = ["mousedown", "touchstart", "wheel"] as const;

export class WarningFramer {
  private map: FramedMap | null = null;
  private input: FramerInput | null = null;
  private seen = new Set<string>();
  private handsOn = false;
  private view: FramedView = null;
  private framedAt = -Infinity;
  private framedMarks = 0;
  private attachedAt = -Infinity;
  /** The warning's view has no room between what lies over the map: the place alone is in the middle, as a page opens then. */
  private tight = false;
  /** Where our own glide is going, until it gets there. */
  private going: Camera | null = null;

  constructor(
    private readonly onView: (v: FramedView) => void,
    private readonly o: { reducedMotion: () => boolean; clock: () => number } = {
      reducedMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      clock: () => performance.now(),
    },
  ) {}

  /**
   * The map on screen. A rebuilt one (new theme, new basemap) keeps the view it had, so nothing moves. One that can't
   * be moved by hand (not `movable`) tells of presses and the wheel all the same: there they only scroll the page. `goesOn`: it takes the place of what
   * stood in for it, and has been seen already.
   */
  attach(map: FramedMap, movable = true, goesOn = false) {
    if (map === this.map) return this.apply();
    this.detach();
    this.map = map;
    if (!goesOn) this.attachedAt = this.o.clock();
    if (movable) for (const t of TOUCHES) map.on(t, this.touched);
    map.on("movestart", this.onMoveStart);
    map.on("moveend", this.onMoveEnd);
    map.on("resize", this.onResize);
    this.apply();
  }

  detach() {
    const { map } = this;
    this.map = null;
    this.going = null;
    if (!map) return;
    for (const t of TOUCHES) map.off(t, this.touched);
    map.off("movestart", this.onMoveStart);
    map.off("moveend", this.onMoveEnd);
    map.off("resize", this.onResize);
  }

  update(input: FramerInput) {
    const was = this.input;
    this.input = input;
    const framed = this.view === "warning";
    // Another place is a fresh start: its warning may frame the map again. Down the road it's only that for a map
    // that still shows our view: one the person zoomed or moved stays as they left it.
    const km = was ? haversineKm(was.place, input.place) : 0;
    if (km > 1 && !(input.travelling && km < STEP_KM && this.handsOn && !framed)) this.reset();
    this.apply();
    // What the map was framed on is over, or was another place's: back to the view it opens with. Without this a map
    // that can't be moved (Daily's) would stay on the empty area.
    if (framed && !this.view && this.map) {
      this.reset();
      this.go(this.wide(input));
    }
  }

  private reset() {
    this.handsOn = false;
    this.seen.clear();
    this.framedAt = -Infinity;
    this.setView(null);
  }

  /** The person has the map: nothing here moves it from now on. */
  readonly touched = () => {
    this.handsOn = true;
    this.going = null;
    this.setView(null);
  };

  /** "Wide view": the opening view without a warning. */
  readonly showWide = () => {
    const { map, input } = this;
    if (!map || !input) return;
    this.handsOn = true;
    this.go(this.wide(input));
    this.setView("wide");
  };

  /** Back to the warning's view. */
  readonly showWarning = () => {
    const to = this.target();
    if (!to) return;
    this.handsOn = true;
    // (Its padding is less than what lies over the map: whoever asks for that sends it here again and again.)
    if (!this.tight || !this.isAt(to)) this.go(to);
    this.setView("warning");
  };

  private apply() {
    const { map, input } = this;
    if (!map || !input?.alert) {
      if (input && !input.alert && this.view) this.setView(null);
      return;
    }
    const { alert } = input;
    if (isSameWarning(alert, this.seen)) {
      this.remember(alert);
      this.refine();
      return;
    }
    if (this.handsOn || !input.enabled) {
      this.remember(alert);
      return;
    }
    const frame = this.frame();
    // Doesn't cover the place, or the map has no size yet: asked again with the next change.
    if (!frame) return;
    this.remember(alert);
    this.framedAt = this.o.clock();
    this.framedMarks = input.marks.length;
    this.tight = false;
    if (this.framedAt - this.attachedAt <= OPENING_MS) this.jump(this.camera(frame));
    else this.go(this.camera(frame));
    this.setView("warning");
  }

  /** While the page is still settling: the same view, fitted to the layout and the storms as they are by now. */
  private refine() {
    const { map, input } = this;
    if (!map || !input || this.view !== "warning") return;
    const age = this.o.clock() - this.framedAt;
    const storms = this.framedMarks === 0 && input.marks.length > 0 && age < MARKS_MS;
    // With hardly any map left the place stays in the middle of it, whatever grows or shrinks around it.
    if (!this.tight && (this.handsOn || (age > SETTLE_MS && !storms))) return;
    const to = this.target();
    if (!to) return;
    this.framedMarks = input.marks.length;
    if (this.isAt(to)) return;
    // A glide on its way there turns to where it should end now.
    if (age <= SETTLE_MS && !this.going) this.jump(to);
    else this.go(to);
  }

  /** Where the warning's view is by now. With no room for it, the place in the middle of what's free: left where it was, it would lie under the warning. */
  private target(): Camera | null {
    const { map, input } = this;
    const frame = this.frame();
    if (frame) {
      this.tight = false;
      return this.camera(frame);
    }
    const area = input?.alert?.geometry;
    if (!map || !input || !area || this.view !== "warning" || !geometryContains(area, input.place)) return null;
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    if (!width || !height) return null;
    this.tight = true;
    return { ...this.wide(input), padding: clampPadding(this.padding(), width, height) };
  }

  private frame(): MapFrame | null {
    const { map, input } = this;
    if (!map || !input?.alert) return null;
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    return warningFrame({ area: input.alert.geometry, place: input.place, marks: input.marks, now: input.now, width, height, padding: input.padding });
  }

  private remember(alert: NonNullable<FramerInput["alert"]>) {
    this.seen.add(alert.id);
    for (const r of alert.references ?? []) this.seen.add(r);
  }

  private padding = (): Insets => ({ top: 0, right: 0, bottom: 0, left: 0, ...this.input?.padding });
  private wide = ({ place, openingZoom }: FramerInput): Camera => ({ center: [place.lon, place.lat], zoom: openingZoom, padding: this.padding() });
  private camera = (f: MapFrame): Camera => ({ center: [f.center.lon, f.center.lat], zoom: f.zoom, padding: this.padding() });

  private isAt(c: Camera): boolean {
    const same = (a: Partial<Insets>) => (["top", "right", "bottom", "left"] as const).every((k) => Math.abs((a[k] ?? 0) - c.padding[k]) < 1);
    if (this.going) return this.going.zoom === c.zoom && this.going.center[0] === c.center[0] && this.going.center[1] === c.center[1] && same(this.going.padding);
    const at = this.map!.getCenter();
    return same(this.map!.getPadding()) && Math.abs(this.map!.getZoom() - c.zoom) < 0.01 && haversineKm({ lat: at.lat, lon: at.lng }, { lat: c.center[1], lon: c.center[0] }) < 0.2;
  }

  private go(to: Camera) {
    const map = this.map!;
    const at = map.getCenter();
    const far = haversineKm({ lat: at.lat, lon: at.lng }, { lat: to.center[1], lon: to.center[0] }) > GLIDE_KM;
    if (far || this.o.reducedMotion() || !(map.getZoom() > 0)) {
      this.jump(to);
      return;
    }
    this.going = null;
    map.easeTo({ ...to, duration: EASE_MS });
    this.going = to;
  }
  private jump(to: Camera) {
    this.going = null;
    this.map!.jumpTo(to);
  }

  private readonly onMoveStart = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) this.touched();
  };
  /**
   * Something else in the app moved the camera while ours was on its way (the map's padding follows the layout with a
   * glide of its own): finish ours first, so that one starts from where the map should be.
   */
  private readonly onMoveEnd = () => {
    const to = this.going;
    if (!to || !this.map) return;
    this.going = null;
    if (!this.isAt(to)) this.jump(to);
  };
  private readonly onResize = () => this.apply();

  private setView(v: FramedView) {
    if (v !== "warning") this.tight = false;
    if (v === this.view) return;
    this.view = v;
    this.onView(v);
  }
}

