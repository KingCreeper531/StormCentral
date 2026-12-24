import { describe, expect, it } from "vitest";
import { mercatorY, type LatLon } from "./geo";
import { freeRect, inRing, placeLabels, rectHitsArea, rectsOverlap, sceneKey, segmentHitsRect, segmentsCross, type LabelScene, type LabelSpot, type Pt } from "./map-labels";
import { kmPerPx, stormArrow, type StormMark } from "./map-marks";
import { workedMs } from "@/lib/test-speed";

const NOW = Date.UTC(2023, 3, 20, 0, 35);
const NORMAN = { lat: 35.2226, lon: -97.4395 };
const WARNING: [number, number][] = [[-97.72, 34.98], [-97.8, 35.16], [-97.67, 35.24], [-97.32, 35.37], [-97.19, 35.08], [-97.72, 34.98]];
const core: StormMark = {
  id: "core", kind: "hail", scan: { lat: 35.205, lon: -97.626 }, now: { lat: 35.218, lon: -97.562 }, headingDeg: 76, speedKt: 26,
  at: NOW + 13 * 60_000, time: "7:48 PM", lines: ["Heaviest rain and hail,", "7 mi west now"], short: "Rain, hail",
};
const rotation: StormMark = { ...core, id: "rot", kind: "rotation", scan: { lat: 35.075, lon: -97.648 }, now: { lat: 35.088, lon: -97.584 }, at: NOW + 20 * 60_000 };
const SIZES = { full: { w: 178, h: 54, signY: 14 }, short: { w: 98, h: 38, signY: 12 }, tag: { w: 74, h: 24 } };

/** The example storm on a map of this size, with the place at this point of it. */
function scene(o: { width: number; height: number; zoom: number; anchor: [number, number]; small?: boolean } & Partial<LabelScene>): LabelScene {
  const world = 512 * 2 ** o.zoom;
  const xy = (p: LatLon) => ({ x: ((p.lon + 180) / 360) * world, y: (0.5 - mercatorY(p.lat) / (2 * Math.PI)) * world });
  const c = xy(NORMAN);
  const to = (p: LatLon): Pt => ({ x: xy(p).x - c.x + o.width * o.anchor[0], y: xy(p).y - c.y + o.height * o.anchor[1] });
  const at = to(NORMAN);
  const view = { kmPerPx: kmPerPx(35.2, o.zoom), place: NORMAN, stopPx: 19 };
  return {
    width: o.width,
    height: o.height,
    area: [WARNING.map(([lon, lat]) => to({ lat, lon }))],
    marks: [core, rotation].map((m) => {
      const a = stormArrow(m, NOW, view);
      return { id: m.id, tail: to(a.tail), dot: to(a.dot), head: to(a.head), sizes: o.small ? { short: SIZES.short, tag: SIZES.tag } : SIZES };
    }),
    place: { at, r: 11, name: { x: at.x + 14, y: at.y - 11, w: 62, h: 22 } },
    padding: o.padding,
    blocks: o.blocks,
    soft: o.soft,
    prev: o.prev,
  };
}

/** Everything a label must never do. */
function check(s: LabelScene, spots: LabelSpot[]) {
  const free = freeRect(s);
  for (const l of spots) {
    expect(l.box.x).toBeGreaterThanOrEqual(free.x);
    expect(l.box.y).toBeGreaterThanOrEqual(free.y);
    expect(l.box.x + l.box.w).toBeLessThanOrEqual(free.x + free.w);
    expect(l.box.y + l.box.h).toBeLessThanOrEqual(free.y + free.h);
    if (l.form !== "tag") expect(rectHitsArea(l.box, s.area ?? [])).toBe(false);
    for (const m of s.marks) expect(segmentHitsRect(m.tail, m.head, l.box)).toBe(false);
    for (const b of s.blocks ?? []) expect(rectsOverlap(l.box, b)).toBe(false);
    if (s.place?.name) expect(rectsOverlap(l.box, s.place.name)).toBe(false);
    for (const o of spots) if (o !== l) expect(rectsOverlap(l.box, o.box)).toBe(false);
  }
  const lines = spots.flatMap((l) => (l.leader ? [l.leader] : []));
  if (lines.length === 2) expect(segmentsCross(lines[0]!.from, lines[0]!.to, lines[1]!.from, lines[1]!.to)).toBe(false);
}

const DAILY_DESKTOP = { width: 984, height: 492, zoom: 8.3, anchor: [0.58, 0.47] as [number, number] };
const RADAR_DESKTOP = {
  width: 984, height: 792, zoom: 8.42, anchor: [0.58, 0.535] as [number, number],
  blocks: [{ x: 16, y: 16, w: 436, h: 130 }, { x: 894, y: 459, w: 74, h: 317 }],
};
const DAILY_PHONE = { width: 390, height: 206, zoom: 7.98, anchor: [0.655, 0.47] as [number, number], small: true };
const RADAR_PHONE = { width: 390, height: 354, zoom: 7.98, anchor: [0.635, 0.59] as [number, number], small: true, blocks: [{ x: 292, y: 300, w: 88, h: 44 }] };

describe("placeLabels", () => {
  it.each([
    ["Daily on a desktop", DAILY_DESKTOP, "full"],
    ["Radar on a desktop", RADAR_DESKTOP, "full"],
    ["Daily on a phone", DAILY_PHONE, "short"],
    ["Radar on a phone", RADAR_PHONE, "short"],
  ])("puts both labels on empty map beside the warning: %s", (_, view, form) => {
    const s = scene(view);
    const spots = placeLabels(s);
    expect(spots.map((l) => [l.id, l.form])).toEqual([["core", form], ["rot", form]]);
    check(s, spots);
    for (const l of spots) expect(["left", "right"]).toContain(l.side);
    // Phones have empty map on the left only, as in the design.
    if (form === "short") expect(spots.map((l) => l.side)).toEqual(["left", "left"]);
  });

  it("falls back to a tag beside the storm where the warning fills the map", () => {
    const s = scene({ width: 390, height: 300, zoom: 9.6, anchor: [0.7, 0.4], small: true });
    const spots = placeLabels(s);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every((l) => l.form === "tag" && l.leader === null)).toBe(true);
    check(s, spots);
  });

  it("leaves a label out when there's no room at all", () => {
    const s = scene({ ...DAILY_PHONE });
    expect(placeLabels({ ...s, padding: { top: 100, bottom: 90 } })).toEqual([]);
    expect(placeLabels({ ...s, width: 0 })).toEqual([]);
  });

  it("gives no label to a storm that's off the map or under the column", () => {
    const s = scene(DAILY_DESKTOP);
    const off = { ...s, marks: s.marks.map((m) => (m.id === "rot" ? { ...m, tail: { x: -300, y: 400 }, dot: { x: -250, y: 390 }, head: { x: -200, y: 380 } } : m)) };
    expect(placeLabels(off).map((l) => l.id)).toEqual(["core"]);
  });

  it("keeps clear of the edges that are covered", () => {
    const s = { ...scene(DAILY_DESKTOP), padding: { left: 372, bottom: 60 } };
    const spots = placeLabels(s);
    check(s, spots);
    for (const l of spots) expect(l.box.x).toBeGreaterThanOrEqual(384);
  });

  it("stays where it is while that's still a good spot", () => {
    const s = scene(RADAR_DESKTOP);
    const first = placeLabels(s);
    // The map moved a little: the labels rode along with it.
    const dx = 37;
    const dy = -21;
    const move = (p: Pt) => ({ x: p.x + dx, y: p.y + dy });
    const moved: LabelScene = {
      ...s,
      area: s.area!.map((r) => r.map(move)),
      marks: s.marks.map((m) => ({ ...m, tail: move(m.tail), dot: move(m.dot), head: move(m.head) })),
      place: { at: move(s.place!.at), r: 11, name: { ...s.place!.name!, ...move(s.place!.name!) } },
      prev: first.map((l) => ({ ...l, box: { ...l.box, ...move(l.box) }, leader: { from: move(l.leader!.from), to: move(l.leader!.to) } })),
    };
    const next = placeLabels(moved);
    check(moved, next);
    expect(next.map((l) => [Math.round(l.box.x), Math.round(l.box.y)])).toEqual(first.map((l) => [Math.round(l.box.x + dx), Math.round(l.box.y + dy)]));
  });

  it("rather stands off a report than on it", () => {
    const s = scene(RADAR_DESKTOP);
    const [a] = placeLabels(s);
    const report = { x: a!.box.x + a!.box.w / 2, y: a!.box.y + a!.box.h / 2 };
    const [b] = placeLabels({ ...s, soft: [report] });
    expect(rectsOverlap(b!.box, { x: report.x - 9, y: report.y - 9, w: 18, h: 18 })).toBe(false);
  });

  it("has no line to a storm's middle that would end under the triangle there", () => {
    const s = scene({ width: 984, height: 792, zoom: 7, anchor: [0.5, 0.5] });
    const marks = s.marks.map((m) => ({ ...m, tailGap: 19 }));
    const spots = placeLabels({ ...s, marks, blocks: marks.map((m) => ({ x: m.tail.x - 14, y: m.tail.y - 10, w: 28, h: 26 })) });
    expect(spots.length).toBeGreaterThan(0);
    for (const l of spots) {
      const { tail } = marks.find((m) => m.id === l.id)!;
      if (l.leader) expect(Math.hypot(l.leader.to.x - tail.x, l.leader.to.y - tail.y)).toBeGreaterThanOrEqual(18.9);
    }
  });

  it("works without a warning or a place", () => {
    const s = scene(DAILY_DESKTOP);
    const spots = placeLabels({ ...s, area: [], place: null });
    expect(spots).toHaveLength(2);
    check({ ...s, area: [], place: null }, spots);
  });

  it("is quick, even around a jagged area", () => {
    const s = scene({ ...DAILY_DESKTOP, width: 2480, height: 1300 });
    const c = s.place!.at;
    const ring = Array.from({ length: 800 }, (_, i) => {
      const r = 260 + 40 * Math.sin(i * 2.3);
      return { x: c.x + r * Math.cos((i / 800) * 2 * Math.PI), y: c.y + r * Math.sin((i / 800) * 2 * Math.PI) };
    });
    const t0 = workedMs();
    placeLabels({ ...s, area: [ring] });
    expect(workedMs() - t0).toBeLessThan(400);
  });

  it("doesn't work through the signs of the whole country for a map of one county", () => {
    const s = scene(RADAR_DESKTOP);
    // A day's storm reports, thousands of pixels off the map.
    const away = Array.from({ length: 20_000 }, (_, i) => ({ x: 6000 + 2500 * Math.cos(i), y: -5000 + 2500 * Math.sin(i * 1.7) }));
    const alone = placeLabels(s);
    const t0 = workedMs();
    expect(placeLabels({ ...s, soft: away })).toEqual(alone);
    expect(workedMs() - t0).toBeLessThan(400);
  });

  it("still sees a sign at the very edge of the map", () => {
    const s = scene(RADAR_DESKTOP);
    const [core] = placeLabels(s);
    const line = core!.leader!;
    // One right on the line, one just off the free map: both as if they were alone.
    const on = { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 };
    const edge = { x: freeRect(s).x - 8, y: core!.box.y + 10 };
    for (const sign of [on, edge]) {
      const [moved] = placeLabels({ ...s, soft: [sign] });
      check(s, [moved!]);
      expect(segmentHitsRect(moved!.leader!.from, moved!.leader!.to, { x: sign.x - 15, y: sign.y - 15, w: 30, h: 30 })).toBe(false);
    }
  });

  it("gives the same answer when it's asked again with nothing moved, so it needn't be asked", () => {
    for (const view of [DAILY_DESKTOP, RADAR_DESKTOP, DAILY_PHONE, RADAR_PHONE]) {
      const s = scene({ ...view, soft: [{ x: 90, y: 90 }, { x: 300, y: 200 }] });
      const first = placeLabels(s);
      expect(placeLabels({ ...s, prev: first })).toEqual(first);
    }
  });
});

describe("sceneKey", () => {
  const sameScene = (a: LabelScene, b: LabelScene) => sceneKey(a) === sceneKey(b);
  const s = scene({ ...RADAR_DESKTOP, soft: [{ x: 90, y: 90 }] });
  it("is true for the same map built again, whatever the labels were", () => {
    expect(sameScene(s, structuredClone(s))).toBe(true);
    expect(sameScene(s, { ...structuredClone(s), prev: placeLabels(s) })).toBe(true);
    expect(sameScene(s, { ...s, padding: { top: 0 }, blocks: [...s.blocks!] })).toBe(true);
  });
  it("doesn't mind signs that are far off the map", () => {
    expect(sameScene(s, { ...s, soft: [{ x: 9000, y: 90 }, ...s.soft!, { x: 90, y: -4000 }] })).toBe(true);
  });
  it.each<[string, (s: LabelScene) => LabelScene]>([
    ["the map's size", (x) => ({ ...x, width: x.width + 1 })],
    ["the covered edges", (x) => ({ ...x, padding: { left: 10 } })],
    ["a card over the map", (x) => ({ ...x, blocks: [...x.blocks!, { x: 1, y: 2, w: 3, h: 4 }] })],
    ["a card that moved", (x) => ({ ...x, blocks: x.blocks!.map((b) => ({ ...b, y: b.y + 1 })) })],
    ["the warning's area", (x) => ({ ...x, area: x.area!.map((r) => r.map((p) => ({ x: p.x + 0.5, y: p.y }))) })],
    ["no warning any more", (x) => ({ ...x, area: [] })],
    ["a storm", (x) => ({ ...x, marks: x.marks.map((m) => ({ ...m, head: { x: m.head.x, y: m.head.y - 1 } })) })],
    ["one storm fewer", (x) => ({ ...x, marks: x.marks.slice(1) })],
    ["the storms' order", (x) => ({ ...x, marks: [...x.marks].reverse() })],
    ["a label's size", (x) => ({ ...x, marks: x.marks.map((m) => ({ ...m, sizes: { ...m.sizes, tag: { w: 80, h: 24 } } })) })],
    ["a form that's gone", (x) => ({ ...x, marks: x.marks.map((m) => ({ ...m, sizes: { short: m.sizes.short!, tag: m.sizes.tag! } })) })],
    ["the place", (x) => ({ ...x, place: { ...x.place!, at: { x: 1, y: 1 } } })],
    ["the place's name", (x) => ({ ...x, place: { ...x.place!, name: null } })],
    ["no place", (x) => ({ ...x, place: null })],
    ["a sign", (x) => ({ ...x, soft: [{ x: 91, y: 90 }] })],
  ])("notices %s", (_, change) => {
    expect(sameScene(s, change(s))).toBe(false);
    expect(sameScene(change(s), s)).toBe(false);
  });
});

describe("shapes", () => {
  it("tells crossing segments from touching ones", () => {
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(true);
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 0 })).toBe(false);
  });
  it("finds a segment through a box", () => {
    const r = { x: 10, y: 10, w: 10, h: 10 };
    expect(segmentHitsRect({ x: 0, y: 15 }, { x: 30, y: 15 }, r)).toBe(true);
    expect(segmentHitsRect({ x: 12, y: 12 }, { x: 14, y: 14 }, r)).toBe(true);
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 30, y: 5 }, r)).toBe(false);
  });
  it("knows a box inside an area, and an area inside a box", () => {
    const ring = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    expect(inRing({ x: 50, y: 50 }, ring)).toBe(true);
    expect(rectHitsArea({ x: 40, y: 40, w: 10, h: 10 }, [ring])).toBe(true);
    expect(rectHitsArea({ x: -10, y: -10, w: 200, h: 200 }, [ring])).toBe(true);
    expect(rectHitsArea({ x: 110, y: 0, w: 10, h: 10 }, [ring])).toBe(false);
  });
});
