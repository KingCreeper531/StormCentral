import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FEW, packLine, squaresNear, unpack, unpackLine, type Packed } from "./format";
import { KNOWN } from "./known";
import { howNear, tornadoesNear } from "./load";
import { fits, joinParts, matchAll, otherWidth, type Part, type Survey } from "./match";
import { firstWarned, momentAt, ribbon, strongest, zoneOf } from "./view";

const MIN = 60_000;
const T = Date.UTC(2024, 4, 21, 20);
/** About 1 km for 0.009 degrees of latitude: due north. */
const north = (km: number) => ({ lat: 40 + km * 0.0090437, lon: -95 });
const part = (id: number, from: number, to: number, a: number, b: number, over: Partial<Part> = {}): Part => ({ id, from: T + from * MIN, to: T + to * MIN, start: north(a), end: north(b), rating: 2, miles: (b - a) / 1.609344, yards: 200, ...over });
const survey = (id: number, a: number, b: number, over: Partial<Survey> = {}): Survey => ({ id, from: T, line: [north(a), north((a + b) / 2), north(b)], rating: 2, yards: 200, edited: 1, ...over });

describe("the official record's tornadoes", () => {
  it("joins the parts of one that crossed county lines, with its longest, widest and strongest", () => {
    const [o, ...more] = joinParts([part(2, 10, 20, 10, 20, { rating: 3, yards: 500 }), part(1, 0, 10, 0, 10), part(3, 20, 25, 20, 24)]);
    expect(more).toEqual([]);
    expect(o).toMatchObject({ id: 1, rating: 3, yards: 500, from: T, to: T + 25 * MIN });
    expect(o!.miles).toBeCloseTo(24 / 1.609, 1);
  });
  it("doesn't join another tornado that began elsewhere or later", () => {
    expect(joinParts([part(1, 0, 10, 0, 10), part(2, 10, 20, 13, 20)])).toHaveLength(2);
    expect(joinParts([part(1, 0, 10, 0, 10), part(2, 14, 20, 10, 20)])).toHaveLength(2);
  });
});

describe("which survey path belongs to which tornado", () => {
  const [o] = joinParts([part(1, 0, 10, 0, 10)]);
  it("goes by day, distance, length and rating", () => {
    expect(fits(o!, survey(1, 0, 10))).toBe("as it is");
    expect(fits(o!, survey(1, 10, 0))).toBe("turned");
    expect(fits(o!, survey(1, 1.9, 10))).toBeNull(); // ends fit, 19 % too short
    expect(fits(o!, survey(1, 0, 10, { rating: 1 }))).toBeNull();
    expect(fits(o!, survey(1, 3, 13))).toBeNull();
    expect(fits(o!, survey(1, 0, 10, { from: T + 13 * 60 * MIN }))).toBeNull();
    // The survey's hours are often wrong.
    expect(fits(o!, survey(1, 0, 10, { from: T - 5 * 60 * MIN }))).toBe("as it is");
  });
  it("turns a path that was drawn from its end", () => expect(matchAll([o!], [survey(1, 10, 0)]).get(o!)!.line[0]).toEqual(north(0)));
  it("shows none when two different ones fit, and the newest of the same one", () => {
    const beside = survey(2, 0, 10, { line: [north(0), { lat: north(5).lat, lon: -94.99 }, north(10)] });
    expect(matchAll([o!], [survey(1, 0, 10), beside]).size).toBe(0);
    expect(matchAll([o!], [survey(1, 0, 10), survey(2, 0.1, 10, { edited: 5 })]).get(o!)!.id).toBe(2);
  });
  it("shows none that two tornadoes could claim", () => {
    const two = joinParts([part(1, 0, 10, 0, 10), part(2, 60, 70, 0.5, 10)]);
    expect(two).toHaveLength(2);
    expect(matchAll(two, [survey(1, 0, 10)]).size).toBe(0);
  });
  it("gives the survey's width only when it's clearly another", () => {
    expect(otherWidth(250, 440)).toBe(440);
    expect(otherWidth(250, 290)).toBeUndefined();
    expect(otherWidth(250, null)).toBeUndefined();
  });
});

describe("one tornado's file", () => {
  const x = unpack({ i: 1, n: "A", g: "KS", z: 6, d: [100, 130], r: 3, l: 12.4, w: 200, a: [4000000, -9500000, 4018087, -9500000], p: packLine([north(0), north(20)]), t: [[0, 100], [5000, 120], [20000, 130]], s: "..13.3....", k: [-1, -1, 0, 1, 2] });
  it("survives packing", () => {
    const line = [{ lat: 35.28412, lon: -97.62833 }, { lat: 35.34101, lon: -97.39987 }];
    expect(unpackLine(packLine(line))).toEqual(line);
  });
  it("knows where it was, and says when that's worked out", () => {
    expect(momentAt(x, 100)).toMatchObject({ known: true, warned: -1 });
    const m = momentAt(x, 110)!;
    expect(m).toMatchObject({ known: false, between: [100, 120] });
    expect(m.at.lat).toBeCloseTo(north(2.5).lat, 3);
    expect(momentAt(x, 125)!.at.lat).toBeCloseTo(north(12.5).lat, 3);
    expect(momentAt(x, 999)!.minute).toBe(130);
    expect(firstWarned(x)).toBe(102);
  });
  it("finds the strongest stretch, and pieces of the path by rating", () => {
    expect(strongest(x)).toEqual({ rating: 3, from: 0.3, to: 0.6 });
    expect(ribbon(x).map((p) => p.rating)).toEqual([-1, 1, 3, -1, 3, -1]);
    expect(ribbon({ ...x, path: null })).toEqual([]);
  });
  it("has the place's clocks", () => expect([zoneOf({ z: 7, g: "AZ" }), zoneOf({ z: 7, g: "CO" })]).toEqual(["America/Phoenix", "America/Denver"]));
  it("asks for the squares around a place", () => {
    expect(squaresNear({ lat: 35.3, lon: -97.5 }, 40)).toEqual(["34_-98"]);
    expect(squaresNear({ lat: 36, lon: -98 }, 40).sort()).toEqual(["34_-100", "34_-98", "36_-100", "36_-98"]);
  });
});

describe("the files in public/tornadoes", () => {
  const dir = path.resolve("public/tornadoes");
  const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Packed[];
  const known = read("known.json").map(unpack);
  const at = (id: number) => known.find((x) => x.i === id)!;
  it("have the well-known ones, as the official record has them", () => {
    expect(known.map((x) => x.i).sort()).toEqual(KNOWN.map((k) => k.id).sort());
    expect(at(451537)).toMatchObject({ r: 5, w: 1900, l: 13.9 });
    expect(at(296616)).toMatchObject({ r: 5, path: null });
    expect(at(1016768)).toMatchObject({ r: 3, w: 250, v: 440, h: 1 });
    expect([at(451537).h, at(296616).h]).toEqual([3, 3]);
  });
  it("say how long Moore and Andover had been warned", () => {
    // Moore: issued 2:40 PM, touched down 2:56 PM. Andover: both at 8:10 PM.
    expect(at(451537).k[0]).toBe(16);
    expect(at(1016768).k[0]).toBe(0);
    expect(at(296616).k[0]).toBeGreaterThan(0);
    expect(at(35937).k).toEqual([]);
  });
  it("are near the places they went through", () => expect(howNear(at(451537), { lat: 35.3395, lon: -97.4867 })).toBeLessThan(2));
  it("single out no home, and hold nothing but numbers and the nearest town", () => {
    for (const f of readdirSync(dir).filter((n) => n !== "squares.json")) {
      for (const x of read(f)) {
        for (const [, , ...counts] of x.b ?? []) expect(counts.reduce((a, b) => a + b, 0), `${f} ${x.i}`).toBeGreaterThanOrEqual(FEW);
        const extra = Object.keys(x).filter((k) => !"i n g z d r l w a h p t s b o v u k".split(" ").includes(k));
        expect(extra, f).toEqual([]);
      }
    }
  });
  it("are all in the list, and one that doesn't come is never said to be empty", async () => {
    const squares = JSON.parse(readFileSync(path.join(dir, "squares.json"), "utf8")) as string[];
    expect(readdirSync(dir).filter((f) => !/^(known|squares)/.test(f)).sort()).toEqual(squares.map((s) => `${s}.json`).sort());
    let there = false;
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url.startsWith("/") && (there || url.endsWith("squares.json")) ? new Response(readFileSync(path.join("public", url))) : new Response("", { status: 404 }))));
    await expect(tornadoesNear({ lat: 35.34, lon: -97.49 })).rejects.toThrow("404");
    // An installed app has none of them: the web app does.
    expect(vi.mocked(fetch).mock.calls.map(([u]) => u)).toContain("https://app.stormcentralwx.com/tornadoes/34_-98.json");
    there = true;
    const near = await tornadoesNear({ lat: 35.34, lon: -97.49 });
    expect(near.find((n) => n.tornado.i === 451537)!.km).toBeLessThan(2);
    expect(near[0]!.tornado.d[0]).toBeGreaterThan(near.at(-1)!.tornado.d[0]);
    // Far out on the ocean: a real "none".
    expect(await tornadoesNear({ lat: 30, lon: -50 })).toEqual([]);
    vi.unstubAllGlobals();
  });
});
