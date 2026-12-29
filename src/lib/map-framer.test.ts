import { describe, expect, it, vi } from "vitest";
import type { PolygonalGeometry } from "./geo";
import { WarningFramer, type FramedMap, type FramerInput } from "./map-framer";
import type { StormMark } from "./map-marks";

const NORMAN = { lat: 35.2226, lon: -97.4395 };
const area = (d: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [[[-97.8, 35 - d], [-97.2, 35 - d], [-97.2, 35.4 + d], [-97.8, 35.4 + d], [-97.8, 35 - d]]] });
const storm: StormMark = { id: "s", kind: "hail", scan: { lat: 35.2, lon: -98 }, now: { lat: 35.2, lon: -97.9 }, headingDeg: 80, speedKt: 26, at: null, time: "", lines: [], short: "" };

type Listener = (e: { originalEvent?: unknown }) => void;
/** A map that records where it's sent and lets the test play the person. */
function fakeMap(at = { ...NORMAN, zoom: 6 }) {
  const on = new Map<string, Set<Listener>>();
  const calls: string[] = [];
  const map = {
    size: { clientWidth: 984, clientHeight: 492 },
    at,
    calls,
    listeners: () => [...on.values()].reduce((n, s) => n + s.size, 0),
    fire: (type: string, e: { originalEvent?: unknown } = {}) => [...(on.get(type) ?? [])].forEach((f) => f(e)),
    on: (type: string, f: Listener) => on.set(type, (on.get(type) ?? new Set()).add(f)),
    off: (type: string, f: Listener) => on.get(type)?.delete(f),
    getContainer: () => map.size,
    getCenter: () => ({ lat: map.at.lat, lng: map.at.lon }),
    getZoom: () => map.at.zoom,
    getPadding: () => map.pad,
    pad: {} as FramerInput["padding"],
    jumpTo: (c: { center: [number, number]; zoom: number; padding: FramerInput["padding"] }) => {
      calls.push("jump");
      map.pad = c.padding;
      map.at = { lat: c.center[1], lon: c.center[0], zoom: c.zoom };
      map.fire("movestart");
      map.fire("moveend");
    },
    // Glides: the test says when it arrives, or that something cut it short.
    easeTo: (c: { center: [number, number]; zoom: number; padding: FramerInput["padding"] }) => {
      calls.push("ease");
      map.arrive = () => {
        map.pad = c.padding;
        map.at = { lat: c.center[1], lon: c.center[0], zoom: c.zoom };
        map.fire("moveend");
      };
    },
    arrive: () => {},
  };
  return map;
}

function setup(o: { reduced?: boolean; /** The map has only just come on screen. */ fresh?: boolean; input?: Partial<FramerInput> } = {}) {
  let clock = 0;
  const views: (string | null)[] = [];
  const framer = new WarningFramer((v) => views.push(v), { reducedMotion: () => o.reduced ?? false, clock: () => clock });
  const map = fakeMap();
  const base: FramerInput = { alert: { id: "w1", geometry: area(0) }, place: NORMAN, marks: [], now: 0, padding: {}, openingZoom: 6, enabled: true, ...o.input };
  const update = (i: Partial<FramerInput> = {}) => framer.update(Object.assign(base, i) && { ...base });
  framer.attach(map as unknown as FramedMap);
  if (!o.fresh) clock += 1_000;
  return { framer, map, views, update, wait: (ms: number) => (clock += ms) };
}

describe("WarningFramer", () => {
  it("is on the warning from the start when that's known as the map opens", () => {
    const { map, update, views } = setup({ fresh: true });
    update();
    expect(map.calls).toEqual(["jump"]);
    expect(views).toEqual(["warning"]);
    expect(map.at.zoom).toBeGreaterThan(7);
  });

  it("goes on for a map that takes the place of what stood in for it: the same view isn't fitted again, and a new warning glides in", () => {
    const { framer, map, update, wait } = setup({ fresh: true });
    update();
    wait(1_000);
    const next = fakeMap({ ...map.at });
    next.pad = map.pad;
    framer.attach(next as unknown as FramedMap, true, true);
    expect(next.calls).toEqual([]);
    expect(map.listeners()).toBe(0);
    // Nobody had a warning yet, and the picture has been seen for a while.
    const late = setup({ fresh: true, input: { alert: null } });
    late.update();
    late.wait(1_000);
    const its = fakeMap();
    late.framer.attach(its as unknown as FramedMap, true, true);
    late.update({ alert: { id: "w1", geometry: area(0) } });
    expect(its.calls).toEqual(["ease"]);
  });

  it("opens on the warning, once", () => {
    const { map, update, views, wait } = setup();
    update();
    map.arrive();
    expect(map.calls).toEqual(["ease"]);
    expect(views).toEqual(["warning"]);
    expect(map.at.zoom).toBeGreaterThan(7);
    wait(60_000);
    // New data, an update with a new shape and id, a new layout: the map stays.
    update({ now: 60_000 });
    update({ alert: { id: "w2", references: ["w1"], geometry: area(0.2) }, padding: { left: 372 } });
    map.fire("resize");
    expect(map.calls).toEqual(["ease"]);
  });

  describe("on a phone held sideways, where the warning itself leaves hardly any map", () => {
    const SIDEWAYS = { clientWidth: 740, clientHeight: 224 };
    /** Where the place is on the map, px from its top (its middle, when the camera is on the place). */
    const middle = (map: ReturnType<typeof fakeMap>) => (map.pad!.top! + map.size.clientHeight - map.pad!.bottom!) / 2;
    it("puts the place in the middle of what's free once the slab is measured", () => {
      const { map, update, views } = setup({ input: { padding: { top: 8, bottom: 8 } } });
      map.size = SIDEWAYS;
      update();
      map.arrive();
      expect(map.at).not.toMatchObject(NORMAN);
      update({ padding: { top: 176, bottom: 8 } });
      expect(map.at).toMatchObject({ ...NORMAN, zoom: 6 });
      expect(middle(map)).toBeGreaterThan(176);
      expect(views).toEqual(["warning"]);
    });
    it("after a turn too, once, and back upright it's on the warning again", () => {
      const { map, framer, update, wait } = setup({ input: { padding: { top: 120, bottom: 8 } } });
      map.size = { clientWidth: 360, clientHeight: 520 };
      update();
      map.arrive();
      const upright = { ...map.at };
      wait(60_000);
      map.size = SIDEWAYS;
      update({ padding: { top: 176, bottom: 8 } });
      framer.showWarning(); // use-radar-camera
      map.arrive();
      expect(map.at).toMatchObject({ ...NORMAN, zoom: 6 });
      const moves = map.calls.length;
      framer.showWarning();
      update({ now: 60_000 });
      expect(map.calls).toHaveLength(moves);
      map.size = { clientWidth: 360, clientHeight: 520 };
      update({ padding: { top: 120, bottom: 8 } });
      map.arrive();
      expect(map.at).toEqual(upright);
    });
    it("leaves a map alone that the person has moved", () => {
      const { map, update } = setup();
      update();
      map.arrive();
      map.fire("mousedown");
      map.size = SIDEWAYS;
      update({ padding: { top: 176, bottom: 8 } });
      expect(map.calls).toEqual(["ease"]);
    });
  });

  it("frames a new warning, and one for another place", () => {
    const { map, update, wait } = setup();
    update();
    map.arrive();
    wait(60_000);
    update({ alert: { id: "other", geometry: area(0.2) } });
    map.arrive();
    expect(map.calls).toEqual(["ease", "ease"]);
    map.fire("mousedown");
    const tulsa = { lat: 36.15, lon: -95.99 };
    const over: PolygonalGeometry = { type: "Polygon", coordinates: [[[-96.3, 36], [-95.7, 36], [-95.7, 36.4], [-96.3, 36.4], [-96.3, 36]]] };
    update({ place: tulsa, alert: { id: "tulsa", geometry: over } });
    // Further than a glide.
    expect(map.calls).toEqual(["ease", "ease", "jump"]);
  });

  it.each(["mousedown", "touchstart", "wheel"])("never moves a map after %s", (type) => {
    const { map, update, views } = setup({ input: { alert: null } });
    update();
    map.fire(type);
    update({ alert: { id: "w1", geometry: area(0) } });
    expect(map.calls).toEqual([]);
    expect(views).toEqual([]);
  });

  it("keeps the view of a map that can't be moved, whatever scrolls or presses over it", () => {
    const { framer, update, views } = setup();
    const still = fakeMap();
    framer.attach(still as unknown as FramedMap, false);
    update();
    still.arrive();
    for (const type of ["wheel", "touchstart", "mousedown"]) still.fire(type);
    expect(views).toEqual(["warning"]);
    framer.showWide();
    expect(views).toEqual(["warning", "wide"]);
  });

  it("nor after a move or zoom of the person's, even in the middle of ours", () => {
    const { map, update, views, wait } = setup();
    update();
    map.fire("movestart", { originalEvent: {} });
    map.fire("moveend");
    wait(100);
    update({ padding: { left: 372 } });
    expect(map.calls).toEqual(["ease"]);
    expect(views).toEqual(["warning", null]);
  });

  it("goes straight there with reduced motion", () => {
    const { map, update } = setup({ reduced: true });
    update();
    expect(map.calls).toEqual(["jump"]);
  });

  it("finishes when another camera move cuts it short", () => {
    const { map, update } = setup();
    update();
    map.fire("moveend");
    expect(map.calls).toEqual(["ease", "jump"]);
    expect(map.at.zoom).toBeGreaterThan(7);
  });

  it("follows the layout while the page settles, and storms that load a moment later", () => {
    const { map, update, wait } = setup();
    update();
    map.arrive();
    wait(400);
    update({ padding: { left: 372 } });
    expect(map.calls).toEqual(["ease", "jump"]);
    wait(3000);
    update({ marks: [storm] });
    map.arrive();
    update({ marks: [{ ...storm, scan: { lat: 35.2, lon: -98.6 } }] });
    expect(map.calls).toEqual(["ease", "jump", "ease"]);
  });

  it("turns a glide that is on its way to the view the layout asks for by then, without a jump", () => {
    const { map, update, wait } = setup();
    update();
    wait(60);
    // The warning's bar, measured a moment after the warning came.
    update({ padding: { top: 96 } });
    expect(map.calls).toEqual(["ease", "ease"]);
    map.arrive();
    expect(map.pad.top).toBe(96);
    expect(map.calls).toEqual(["ease", "ease"]);
  });

  it("waits for a map that has no size yet", () => {
    const { map, update } = setup();
    map.size = { clientWidth: 0, clientHeight: 0 };
    update();
    expect(map.calls).toEqual([]);
    map.size = { clientWidth: 984, clientHeight: 492 };
    map.fire("resize");
    expect(map.calls).toEqual(["ease"]);
  });

  it("leaves the map alone when it opened for something else", () => {
    const { map, update } = setup({ input: { enabled: false } });
    update();
    update({ enabled: true });
    expect(map.calls).toEqual([]);
  });

  it("goes to the wide view and back when asked, and stays", () => {
    const { framer, map, update, views, wait } = setup();
    update();
    map.arrive();
    framer.showWide();
    map.arrive();
    expect(map.at).toEqual({ ...NORMAN, zoom: 6 });
    wait(100);
    update({ padding: { left: 372 } });
    framer.showWarning();
    expect(views).toEqual(["warning", "wide", "warning"]);
    expect(map.calls).toEqual(["ease", "ease", "ease"]);
  });

  it("keeps the view when the map is built again, and lets go of the old one", () => {
    const { framer, map, update } = setup();
    update();
    map.arrive();
    const next = fakeMap(map.at);
    framer.attach(next as unknown as FramedMap);
    update();
    expect(next.calls).toEqual([]);
    expect(map.listeners()).toBe(0);
    framer.detach();
    expect(next.listeners()).toBe(0);
  });

  it("says when the warning is over", () => {
    const { update, views } = setup();
    update();
    update({ alert: null });
    expect(views).toEqual(["warning", null]);
  });

  it("goes back to the wide view when the warning is over, unless the person has the map", () => {
    const { map, update, wait } = setup();
    update();
    map.arrive();
    expect(map.at.zoom).toBeGreaterThan(7);
    wait(60_000);
    update({ alert: null });
    map.arrive();
    expect(map.at).toEqual({ ...NORMAN, zoom: 6 });
    // The same warning again, after an answer without it: shown again.
    update({ alert: { id: "w1", geometry: area(0) } });
    map.arrive();
    map.fire("wheel");
    update({ alert: null });
    expect(map.calls).toEqual(["ease", "ease", "ease"]);
  });

  it("doesn't stay close up when the next place has no warning", () => {
    const { map, update, views } = setup();
    update();
    map.arrive();
    const tulsa = { lat: 36.15, lon: -95.99 };
    update({ place: tulsa, alert: null });
    expect(map.at).toEqual({ ...tulsa, zoom: 6 });
    expect(views).toEqual(["warning", null]);
  });

  describe("on the road", () => {
    const down = (n: number) => ({ place: { lat: NORMAN.lat + n * 0.02, lon: NORMAN.lon }, travelling: true });

    it("leaves a map alone that the person zoomed, for the whole drive", () => {
      const { map, update, views } = setup({ input: { travelling: true } });
      update();
      map.arrive();
      map.fire("wheel");
      for (const n of [1, 2, 3]) update(down(n));
      // The storms' own framing has the place in its name.
      update({ ...down(4), alert: { id: "storms 35.3,-97.4", geometry: area(0) } });
      expect(map.calls).toEqual(["ease"]);
      expect(views).toEqual(["warning", null]);
    });

    it("and one on the wide view", () => {
      const { framer, map, update, views } = setup({ input: { travelling: true } });
      update();
      map.arrive();
      framer.showWide();
      map.arrive();
      update(down(1));
      expect(map.calls).toEqual(["ease", "ease"]);
      expect(views).toEqual(["warning", "wide"]);
    });

    it("but keeps the warning in view while nobody touched it, and starts afresh after a jump", () => {
      const { map, update } = setup({ input: { travelling: true } });
      update();
      map.arrive();
      update(down(1));
      expect(map.calls).toEqual(["ease", "ease"]);
      map.arrive();
      map.fire("wheel");
      // The position was wrong until now: this is another place.
      update({ place: { lat: 35.2, lon: -97.75 }, travelling: true });
      expect(map.calls).toHaveLength(3);
    });
  });

  it("asks the browser about motion and time by default", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const map = fakeMap();
    const framer = new WarningFramer(() => {});
    framer.attach(map as unknown as FramedMap);
    framer.update({ alert: { id: "w", geometry: area(0) }, place: NORMAN, marks: [], now: 0, padding: {}, openingZoom: 6, enabled: true });
    expect(map.calls).toEqual(["jump"]);
    vi.unstubAllGlobals();
  });
});
