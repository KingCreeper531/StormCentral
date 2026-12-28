import { describe, expect, it } from "vitest";
import { ES } from "./i18n/es";
import { TVS_BADGE_R, TVS_BADGES, TVS_GROUP_PX, TVS_KEY, TVS_SHAPE, TVS_TITLE, tvsBox, tvsCells, tvsParts, tvsSpots, type TvsAsk, type TvsSpot } from "./tvs-marks";
import { TVS_CAUTION, TVS_MEANING, tvsNear } from "./tvs-words";

const at = (id: string, x: number, y: number, more: Partial<TvsAsk> = {}): TvsAsk => ({ id, tvs: "TVS", at: { x, y }, ...more });
const where = (s: { at: { x: number; y: number }; off: { x: number; y: number } }) => ({ x: s.at.x + s.off.x, y: s.at.y + s.off.y });

describe("the triangles for radar-detected rotation", () => {
  it("are there for every TVS and ETVS, and for nothing else", () => {
    const cells = [{ id: "a", tvs: "TVS" as const }, { id: "b", tvs: null }, { id: "c", tvs: "ETVS" as const }];
    expect(tvsCells(cells).map((c) => c.id)).toEqual(["a", "c"]);
    const spots = tvsSpots([at("a", 0, 0), at("c", 200, 0, { tvs: "ETVS", rangeKm: 230 })]);
    expect(spots.map((s) => [s.id, s.tvs])).toEqual([["a", "TVS"], ["c", "ETVS"]]);
  });

  it("stand exactly where the radar found the rotation", () => {
    for (const s of tvsSpots([at("a", 10, 20), at("b", 300, 40, { arrow: true })])) expect(s.off).toEqual({ x: 0, y: 0 });
  });

  it("share one where they'd hide each other, and none is lost", () => {
    const pile = [at("GLD-N1", 100, 100, { rangeKm: 107 }), at("LNX-B2", 108, 104, { tvs: "ETVS", rangeKm: 190 }), at("UEX-C3", 96, 95, { rangeKm: 160 }), at("DDC-K9", 100 + TVS_GROUP_PX + 12, 100)];
    const spots = tvsSpots(pile);
    expect(spots).toHaveLength(2);
    expect(spots.flatMap((s) => s.ids).sort()).toEqual(pile.map((p) => p.id).sort());
    // A TVS before an ETVS, then the one nearest its radar.
    expect(spots.find((s) => s.ids.length === 3)!.ids).toEqual(["GLD-N1", "UEX-C3", "LNX-B2"]);
    // The same pile, in whatever order the detections come.
    expect(tvsSpots([...pile].reverse())).toEqual(spots);
  });

  it("have our arrow's storm on top, and are filled as soon as one of them is a TVS", () => {
    const [s] = tvsSpots([at("far", 100, 100, { rangeKm: 90 }), at("ours", 104, 102, { tvs: "ETVS", rangeKm: 180, arrow: true })]);
    expect(s).toMatchObject({ id: "ours", tvs: "TVS", ids: ["ours", "far"], at: { x: 104, y: 102 } });
  });

  it("are small only where all of them are, and stand where they would anyway", () => {
    const pile = (...small: boolean[]) => small.map((s, i) => at(`s${i}`, 100 + 3 * i, 100, { small: s }));
    expect(tvsSpots(pile(true))[0]!.small).toBe(true);
    expect(tvsSpots(pile(true, true))[0]!.small).toBe(true);
    for (const mixed of [pile(true, false), pile(false, true), pile(true, true, false)]) {
      const [s, ...others] = tvsSpots(mixed);
      expect(others).toEqual([]);
      expect(s!.small).toBeFalsy();
    }
    // One of the other kind under it is a large one: the rule never makes it small.
    expect(tvsSpots([at("a", 0, 0, { small: true }), at("b", 4, 0, { tvs: "ETVS" })])[0]).toMatchObject({ tvs: "TVS", small: undefined });
    const where = (list: TvsAsk[]) => tvsSpots(list).map((s) => ({ ...s, small: undefined }));
    const all = [at("a", 0, 0, { rangeKm: 50 }), at("b", 10, 0, { rangeKm: 40 }), at("c", 90, 0)];
    expect(where(all.map((a) => ({ ...a, small: true })))).toEqual(where(all));
  });

  it.each([1, 2.7])("step aside for the place's marker, its name and words on the picture (scale %s)", (scale) => {
    const place = { at: { x: 200, y: 200 }, r: 12 };
    const name = { x: 216, y: 188, w: 90, h: 24 };
    const bounds = { x: 0, y: 0, w: 800, h: 600 };
    for (const start of [[200, 200], [205, 196], [230, 200], [190, 214], [4, 300]] as const) {
      const [s] = tvsSpots([at("a", start[0], start[1])], { discs: [place], rects: [name], bounds }, scale);
      const box = tvsBox(s!, scale);
      expect(box.x).toBeGreaterThanOrEqual(0);
      for (const p of tvsParts(s!, scale)) expect(p.x < name.x + name.w && name.x < p.x + p.w && p.y < name.y + name.h && name.y < p.y + p.h, String(start)).toBe(false);
      const c = where(s!);
      expect(Math.hypot(c.x - place.at.x, c.y - place.at.y)).toBeGreaterThan(place.r);
      // Never further than about twice its own size, so it still belongs to its storm.
      expect(Math.hypot(s!.off.x, s!.off.y)).toBeLessThan(2.2 * TVS_SHAPE.w * scale);
    }
  });

  it("stay where they are rather than disappear when there's no free spot", () => {
    const [s] = tvsSpots([at("a", 300, 300)], { rects: [{ x: 0, y: 0, w: 600, h: 600 }] });
    expect(s).toMatchObject({ id: "a", off: { x: 0, y: 0 } });
  });

  it("don't end up on each other when two step aside", () => {
    const [a, b] = tvsSpots([at("a", 200, 190), at("b", 200, 211)], { discs: [{ at: { x: 200, y: 200 }, r: 12 }] });
    expect(Math.hypot(where(a!).x - where(b!).x, where(a!).y - where(b!).y)).toBeGreaterThanOrEqual(TVS_GROUP_PX);
    // Nor on one that has its own spot already.
    const [c, d] = tvsSpots([at("a", 200, 197), at("b", 200, 160)], { discs: [{ at: { x: 200, y: 200 }, r: 12 }] });
    expect(d!.off).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(where(c!).x - 200, where(c!).y - 160)).toBeGreaterThanOrEqual(TVS_GROUP_PX);
  });

  it("have their number where it can't be taken for another triangle's", () => {
    // Zoomed far out on May 17, 2019: five in one place, one elevated just above them, and the place's marker beside them.
    const five = [0, 1, 2, 3, 4].map((n) => at(`TVS-${n}`, 893, 490, { rangeKm: n }));
    const above = at("GLD-R1", 880, 462, { tvs: "ETVS" });
    const place = { at: { x: 902, y: 467 }, r: 10.25 };
    const disc = (s: TvsSpot) => ({ x: where(s).x + TVS_BADGES[s.badge]!.x, y: where(s).y + TVS_BADGES[s.badge]!.y });
    const [s, other] = tvsSpots([...five, above], { discs: [place] });
    expect(s!.ids).toHaveLength(5);
    for (const p of tvsParts(other!)) {
      const { x, y } = disc(s!);
      expect(Math.hypot(Math.max(p.x - x, 0, x - p.x - p.w), Math.max(p.y - y, 0, y - p.y - p.h))).toBeGreaterThan(TVS_BADGE_R - 2);
    }
    expect(Math.hypot(disc(s!).x - place.at.x, disc(s!).y - place.at.y)).toBeGreaterThan(place.r + TVS_BADGE_R);
    // On its usual side where nothing is in the way.
    expect(tvsSpots(five)[0]!.badge).toBe(0);
  });

  it("know the others that may be the same rotation, nearest first", () => {
    const n1 = { id: "GLD-N1", tvs: "TVS" as const, lat: 40.1, lon: -100.96 };
    const all = [n1, { ...n1, id: "LNX-B2", lat: 40.2 }, { ...n1, id: "UEX-C3", lat: 40.14 }, { ...n1, id: "GLD-Q8", lat: 40.4 }];
    expect(tvsNear(n1, all).map((c) => [c.id, Math.round(c.apartKm)])).toEqual([["UEX-C3", 4], ["LNX-B2", 11]]);
  });
});

describe("the words for it", () => {
  const said = [...Object.values(TVS_TITLE), ...Object.values(TVS_MEANING), ...Object.values(TVS_KEY), TVS_CAUTION];
  it("say what the radar found, and don't sound like a warning", () => {
    for (const s of [...Object.values(TVS_TITLE), ...Object.values(TVS_MEANING)]) {
      expect(s).toMatch(/rotation/);
      expect(s).not.toMatch(/warning|danger|take cover|shelter|!/i);
    }
    expect(TVS_CAUTION).toMatch(/most of these happen without a tornado/i);
    expect(TVS_CAUTION).toMatch(/National Weather Service/);
  });
  it("are there in Spanish", () => {
    for (const s of said) expect(ES[s as keyof typeof ES], s).toBeTruthy();
  });
});
