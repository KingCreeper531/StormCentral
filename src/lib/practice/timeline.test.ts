import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { haversineKm } from "../geo";
import { translator } from "../i18n/core";
import { corners, fromOffset, moved, toOffset } from "./move";
import { ANCHOR, ARRIVES_MS, END_MS, FRAMES, frameUrl, HERE_FROM_MS, OUTLINE, RADIUS_KM } from "./storm";
import { duration, frameAt, isOver, minutesLeft, passed, resultOf, sayAt, SPEED, stageAt } from "./timeline";

const t = translator("en");
const MIN = 60_000;
const at = (own: number, even = own) => ({ own, even });

describe("the storm's time", () => {
  it("comes, is there and passes", () => {
    expect([0, HERE_FROM_MS - 1].map(stageAt)).toEqual(["coming", "coming"]);
    expect([HERE_FROM_MS, ARRIVES_MS].map(stageAt)).toEqual(["here", "here"]);
    expect(stageAt(12 * MIN)).toBe("passed");
    expect(isOver(END_MS - 1)).toBe(false);
    expect(isOver(END_MS)).toBe(true);
  });

  it("counts the minutes down, never up and never to nothing while it's coming", () => {
    let last = Infinity;
    for (let s = 0; s < HERE_FROM_MS; s += 1000) {
      const left = minutesLeft(s);
      expect(left).toBeLessThanOrEqual(last);
      expect(left).toBeGreaterThanOrEqual(1);
      last = left;
    }
    expect(minutesLeft(0)).toBe(10);
  });

  it("takes 15 minutes, or two and a half", () => {
    expect(END_MS / SPEED.full).toBe(15 * MIN);
    expect(END_MS / SPEED.short).toBe(2.5 * MIN);
  });

  it("shows the newest radar there was, never one from later", () => {
    for (let s = 0; s <= END_MS; s += 5000) expect(frameAt(s).at).toBeLessThanOrEqual(s);
    expect(frameAt(END_MS)).toBe(FRAMES.at(-1));
    expect(FRAMES.every((f, i) => !i || f.at > FRAMES[i - 1]!.at)).toBe(true);
  });

  it("has every picture, in both sets of colors", () => {
    const pub = path.resolve(import.meta.dirname, "../../../public");
    for (const f of FRAMES) for (const safe of [false, true]) expect(existsSync(path.join(pub, frameUrl(f.id, safe))), f.id).toBe(true);
  });

  it("says each thing once", () => {
    const ids: string[] = [];
    for (let s = 0; s <= END_MS; s += 250) {
      const { id } = sayAt(s, { safe: false, quiet: false, t });
      if (ids.at(-1) !== id) ids.push(id);
    }
    expect(ids).toEqual(["start", "confirmed", "5", "2", "here", "passed"]);
  });
});

describe("the person's time", () => {
  it("doesn't mind a clock that is set meanwhile", () => {
    expect(passed(at(1000), at(1000 + 90_000))).toBe(90_000);
    // Two hours on, and one back.
    expect(passed(at(0), { own: 120 * MIN, even: 90_000 })).toBe(90_000);
    expect(passed(at(0), { own: -60 * MIN, even: 90_000 })).toBe(90_000);
  });
  it("counts the time in which the phone's screen was off", () => {
    expect(passed(at(0), { own: 3 * MIN, even: MIN })).toBe(3 * MIN);
  });
  it("is said in minutes and seconds", () => {
    expect([48_000, 112_000, 120_000, 59_700].map((ms) => duration(ms, t))).toEqual(["48 s", "1 min 52 s", "2 min", "1 min"]);
  });
  it("is measured against the real storm, also after the short version", () => {
    expect(resultOf(2 * MIN)).toEqual({ took: 2 * MIN, inTime: true });
    expect(resultOf(HERE_FROM_MS).inTime).toBe(false);
    expect(resultOf(null).inTime).toBe(false);
  });
});

describe("moving the storm", () => {
  const towns = { Miami: { lat: 25.77, lon: -80.19 }, Minneapolis: { lat: 44.98, lon: -93.27 }, Seattle: { lat: 47.61, lon: -122.33 }, Honolulu: { lat: 21.31, lon: -157.86 } };

  it("goes there and back", () => {
    const o = toOffset(towns.Miami, fromOffset(towns.Miami, { east: 31, north: -12 }));
    expect(o.east).toBeCloseTo(31, 6);
    expect(o.north).toBeCloseTo(-12, 6);
  });

  it.each(Object.entries(towns))("keeps the warning's size and shape in %s", (_, town) => {
    const there = moved(OUTLINE, ANCHOR, town);
    OUTLINE.forEach((p, i) => {
      expect(haversineKm(town, there[i]!)).toBeCloseTo(haversineKm(ANCHOR, p), 1);
      const next = (i + 1) % OUTLINE.length;
      // Less than a hundredth off: the earth is a little rounder in one place than in another.
      expect(haversineKm(there[i]!, there[next]!) / haversineKm(p, OUTLINE[next]!)).toBeCloseTo(1, 2);
    });
  });

  it.each(Object.entries(towns))("puts the middle of the picture on %s", (_, town) => {
    const [[west, north], [east], , [, south]] = corners(town, RADIUS_KM);
    const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const lat = (Math.atan(Math.exp((y(north) + y(south)) / 2)) * 360) / Math.PI - 90;
    // The map stretches the picture evenly between its corners; that puts the middle off by a pixel or so.
    expect(haversineKm(town, { lat, lon: (west + east) / 2 })).toBeLessThan(0.4);
  });

  it("has the place inside the moved warning, as Andover was", () => {
    expect(ANCHOR.lat).toBeGreaterThan(37.53);
    const o = moved(OUTLINE, ANCHOR, towns.Miami).map((p) => toOffset(towns.Miami, p));
    const inside = o.reduce((hit, a, i) => {
      const b = o[(i + o.length - 1) % o.length]!;
      return a.north > 0 !== b.north > 0 && 0 < ((b.east - a.east) * -a.north) / (b.north - a.north) + a.east ? !hit : hit;
    }, false);
    expect(inside).toBe(true);
  });
});
