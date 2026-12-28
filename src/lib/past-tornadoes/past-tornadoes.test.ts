import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FEW, packLine, pointsAtHome, squaresNear, together, unpack, unpackLine, withoutHome, type Packed } from "./format";
import { CLOSED_FROM } from "../../../scripts/past-tornadoes/sources";
import { KNOWN } from "./known";
import { warnedNow } from "@/hooks/use-past-in-view";
import { crosses, howNear, nearestFirst, tornadoesIn, tornadoesNear } from "./load";
import { APART, fits, joinParts, matchAll, otherWidth, SAME, type Part, type Survey } from "./match";
import { beside, firstWarned, momentAt, ratingPlaces, ribbon, strongest, timeAnchor, wholeZoom, yearOf, yearPlaces, zoneOf } from "./view";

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

describe("one county, one county line, one month", () => {
  const at = (id: number, county: string, from: number, a: number, over: Partial<Part> = {}) => part(id, from, from + 10, a, a + 10, { county, month: "202405", ...over });
  it("two entries of one county are two tornadoes, unless a month ends between them", () => {
    expect(joinParts([at(1, "KS-1", 0, 0), at(2, "KS-1", 10, 10)])).toHaveLength(2);
    expect(joinParts([at(1, "KS-1", 0, 0), at(2, "KS-1", 10, 10, { month: "202406" })])).toHaveLength(1);
    expect(joinParts([at(1, "KS-1", 0, 0), at(2, "KS-3", 10, 10)])).toHaveLength(1);
  });
  it("one that comes back into a county is still one", () => expect(joinParts([at(1, "KS-1", 0, 0), at(2, "KS-3", 10, 10), at(3, "KS-1", 20, 20)])).toHaveLength(1));
  it("the nearest end goes on, not the first in the list", () => {
    const [a, b] = joinParts([at(1, "IL-1", 0, 0), at(2, "IL-1", 1, 1.2), at(3, "IN-1", 11, 11.2)]);
    expect([a!.parts.map((p) => p.id), b!.parts.map((p) => p.id)]).toEqual([[1], [2, 3]]);
  });
  it("pairs looked at by hand are joined, or kept apart, whatever the rule says", () => {
    const [[x, y], [v, w]] = [SAME[0]!, APART[0]!];
    expect(joinParts([at(x, "AL-1", 0, 0, { killed: 1 }), at(y, "GA-1", 12, 13, { killed: 2 })])[0]).toMatchObject({ killed: 3 });
    expect(joinParts([at(v, "OK-1", 0, 0), at(w, "OK-3", 10, 10)])).toHaveLength(2);
    for (const list of [SAME, APART]) expect(new Set(list.map(String)).size).toBe(list.length);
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
  it("say how many died and were hurt, as the official entries count them", () => {
    expect([at(451537).c, at(296616).c, at(1016768).c]).toEqual([[24, 212], [161, 1150], [0, 6]]);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json")) for (const x of read(f)) if (x.c) expect(x.h, `${f} ${x.i}`).toBe(x.c[0] > 1 ? 3 : x.c[0] ? 2 : 1);
  });
  it("count the dead of a tornado that crossed a county line on one page, and keep two of one county apart", () => {
    const one = (file: string, id: number) => read(`${file}.json`).find((x) => x.i === id);
    expect([one("34_-86", 87295)?.c, one("34_-86", 300459)?.c]).toEqual([[2, 2], [4, 12]]);
    expect(one("34_-86", 87298)).toBeUndefined();
    expect(one("36_-100", 110644)?.l).toBe(21.9);
  });
  it("point at no home where somebody died: nothing of a path under a mile, and its place only roughly", () => {
    let n = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json"))
      for (const x of read(f).filter(pointsAtHome)) {
        n++;
        expect(Object.keys(x).filter((k) => "ptsqbovu".includes(k)), `${f} ${x.i}`).toEqual([]);
        expect(x.a.every((v) => v % 1000 === 0), `${f} ${x.i}`).toBe(true);
      }
    expect(n).toBeGreaterThan(10);
    const x = { i: 1, h: 2, l: 0.4, p: "abc", s: "1", b: [[0, 0, 3]], a: [3012345, -9512345, 3012945, -9512945], k: [5, 6] } as unknown as Packed;
    expect(withoutHome(x)).toEqual({ i: 1, h: 2, l: 0.4, a: [3012000, -9512000, 3013000, -9513000], k: [5] });
  });
  it("never let a block stand alone, nor one stretch where people were hurt", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json")) for (const x of read(f)) expect(withoutHome(x), `${f} ${x.i}`).toEqual(x);
    const row = (n: number, y = 0) => Array.from({ length: n }, (_, i) => [i, y, 3]);
    expect(together([...row(4), [9, 9, 4]])).toEqual([]);
    expect(together([...row(5), [9, 9, 4], [5, 1, 3]])).toHaveLength(6); // the last touches with a corner
    const x = { i: 1, l: 5, s: ".2..3", q: [0, 0, 1, 1, 0, 0, 0, 0, 1, 1], p: "abc", b: row(5) } as unknown as Packed;
    expect(withoutHome(x)).toEqual(x);
    expect(withoutHome({ ...x, h: 1 })).toEqual({ i: 1, h: 1, l: 5, p: "abc", b: row(5) });
    expect(withoutHome({ ...x, h: 2, s: "123.." })).toEqual({ ...x, h: 2, s: "123..", q: [0, 0, 1, 1, 0, 0, 0, 0, 0, 0] });
    // The one alone goes, the others stay; two are too few.
    const q = Array.from({ length: 14 }, (_, i) => i);
    expect(withoutHome({ ...x, h: 2, s: "4..121.", q })).toMatchObject({ s: "...121.", q: [0, 0, 0, 0, 0, 0, 6, 7, 8, 9, 10, 11, 0, 0] });
    expect(withoutHome({ ...x, h: 2, s: "12..3.." }).s).toBeUndefined();
  });
  it("never rate a stretch or block above the whole tornado", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json")) for (const x of read(f)) expect(Math.max(-1, ...[...(x.s ?? "")].filter((c) => c !== ".").map(Number), ...(x.b ?? []).map((b) => b.length - 3)), `${f} ${x.i}`).toBeLessThanOrEqual(x.r);
  });
  it("have nothing of the storms that test forecasts not made public yet, and say so to whoever looks for data", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json")) for (const x of read(f)) expect(x.d[0] * MIN, `${f} ${x.i}`).toBeLessThan(CLOSED_FROM);
    expect(readFileSync(path.join(dir, "README.md"), "utf8").split("\n")[0]).toBe("Not for building or testing forecasts: these outcomes are closed to them.");
  });
  it("single out no home, and hold nothing but numbers and the nearest town", () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "squares.json")) {
      for (const x of read(f)) {
        for (const [, , ...counts] of x.b ?? []) expect(counts.reduce((a, b) => a + b, 0), `${f} ${x.i}`).toBeGreaterThanOrEqual(FEW);
        const extra = Object.keys(x).filter((k) => !"i n g z d r l w a h c p t s q b o v u k".split(" ").includes(k));
        expect(extra, f).toEqual([]);
      }
    }
  });
  it("are all in the list, and one that doesn't come is never said to be empty", async () => {
    const squares = JSON.parse(readFileSync(path.join(dir, "squares.json"), "utf8")) as string[];
    expect(readdirSync(dir).filter((f) => !/^(known|squares|README)/.test(f)).sort()).toEqual(squares.map((s) => `${s}.json`).sort());
    let there = false;
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url.startsWith("/") && (there || url.endsWith("squares.json")) ? new Response(readFileSync(path.join("public", url))) : new Response("", { status: 404 }))));
    await expect(tornadoesNear({ lat: 35.34, lon: -97.49 })).rejects.toThrow("404");
    // An installed app has none of them: the web app does.
    expect(vi.mocked(fetch).mock.calls.map(([u]) => u)).toContain("https://app.stormcentralwx.com/tornadoes/34_-98.json");
    there = true;
    const near = await tornadoesNear({ lat: 35.34, lon: -97.49 });
    expect(near.find((n) => n.tornado.i === 451537)!.km).toBeLessThan(2);
    expect(near[0]!.tornado.d[0]).toBeGreaterThan(near.at(-1)!.tornado.d[0]);
    // The radar map's view: only what goes through it, the strongest first.
    const box = { south: 35.3, north: 35.36, west: -97.55, east: -97.45 };
    const seen = await tornadoesIn(box);
    expect(seen[0]!.tornado.i).toBe(451537);
    expect(seen.length).toBeLessThan(near.length);
    const from = nearestFirst(seen, { lat: 35.34, lon: -97.49 }).map((n) => n.km);
    expect(from).toEqual([...from].sort((a, b) => a - b));
    // Far out on the ocean: a real "none".
    expect(await tornadoesNear({ lat: 30, lon: -50 })).toEqual([]);
    vi.unstubAllGlobals();
  });
});

describe("the names beside a path on the map", () => {
  const along = (lat: number, lon: number, more = {}) => ({ path: [{ lat: 40, lon: -95 }, { lat: 40 + lat, lon: -95 + lon }], outlines: [], w: 400, d: [0, 60], ...more }) as unknown as Parameters<typeof beside>[0];
  it("turn away from the line, whichever way the tornado went", () => {
    const both = (x: Parameters<typeof beside>[0]) => [beside(x, 0.5, true).anchor, beside(x, 0.5, false).anchor];
    expect(both(along(0, 0.2))).toEqual(["bottom", "top"]);
    for (const way of [1, -1]) {
      expect(both(along(0.1 * way, 0.1 * way)), "rising").toEqual(["bottom-right", "top-left"]);
      expect(both(along(-0.1 * way, 0.1 * way)), "falling").toEqual(["bottom-left", "top-right"]);
    }
    expect(both(along(0.2, 0.001))).toEqual(["right", "left"]);
  });
  it("stand off its widest, above and below", () => {
    const [up, down] = [true, false].map((u) => beside(along(0, 0.2), 0.5, u).at.lat - 40);
    // Half of 400 yards; a degree is measured a little differently here.
    expect(Math.abs(up! * 111_195 - 200 * 0.9144)).toBeLessThan(2);
    expect(down).toBeCloseTo(-up!, 6);
  });
  it("stand off the survey's outlines where there are any", () => {
    const ring = [[39.99, -95.1], [40.03, -95.1], [40.03, -94.7], [39.99, -94.7], [39.99, -95.1]].map(([lat, lon]) => ({ lat, lon }));
    const x = along(0, 0.2, { outlines: [{ rating: 1, ring }] });
    expect(beside(x, 0.5, true).at.lat).toBeCloseTo(40.03, 4);
    expect(beside(x, 0.5, false).at.lat).toBeCloseTo(39.99, 4);
  });
  it("leave the time where there's room, and off the line", () => {
    expect([0.1, 0.5, 0.9].map((a) => timeAnchor(along(0.1, 0.1), a, a))).toEqual(["top-left", "bottom-right", "bottom-right"]);
    expect([0.1, 0.5, 0.9].map((a) => timeAnchor(along(-0.1, 0.1), a, a))).toEqual(["bottom-left", "bottom-left", "top-right"]);
    expect([0.1, 0.5, 0.9].map((a) => timeAnchor(along(0, 0.1), a, a))).toEqual(["bottom-left", "bottom", "bottom-right"]);
    for (const x of [along(0.2, 0.001), along(-0.2, 0.001)]) expect(timeAnchor(x, 0.5, 0.5)).toBe(beside(x, 0.5, true).anchor);
  });
  it("are one for each stretch, and only the strongest where the survey drew outlines", () => {
    expect(ratingPlaces(along(0, 0.2, { s: "11.2" }))).toEqual([{ share: 0.25, rating: 1 }, { share: 0.875, rating: 2 }]);
    expect(ratingPlaces(along(0, 0.2, { s: ".33.1", outlines: [{ rating: 3, ring: [] }] }))).toEqual([{ share: 0.4, rating: 3 }]);
    expect(ratingPlaces(along(0, 0.2))).toEqual([]);
  });
  it("say the year twice on the whole path, and more often closer in", () => {
    const x = along(0, 0.2);
    const shown = (z: number) => yearPlaces(x).filter((y) => y.from <= z).length;
    expect([0, 1.5, 2.5].map((n) => shown(wholeZoom(x) + n))).toEqual([2, 6, 14]);
  });
});

it("the year is that of the clock where it was", () => {
  const d = Date.UTC(2011, 0, 1, 2) / MIN;
  expect([yearOf({ g: "MS", z: 6, d: [d, d] }), yearOf({ g: "MS", z: 6, d: [d + 300, d + 300] })]).toEqual(["2010", "2011"]);
});

describe("past tornadoes on the radar map", () => {
  const box = { south: 35, north: 36, west: -98, east: -97 };
  it("are those whose way crosses the view, also without a point in it", () => {
    expect(crosses([{ lat: 35.5, lon: -99 }, { lat: 35.5, lon: -96 }], box)).toBe(true);
    expect(crosses([{ lat: 34, lon: -99 }, { lat: 34.9, lon: -96 }], box)).toBe(false);
    expect(crosses([{ lat: 34.5, lon: -98.2 }, { lat: 36.5, lon: -98.1 }], box)).toBe(false);
    expect(crosses([{ lat: 35.5, lon: -97.5 }], box)).toBe(true);
  });
  it("go while a tornado or severe thunderstorm warning touches it, and for no other", () => {
    const a = (event: string, west: number) => ({ event, geometry: { type: "Polygon", coordinates: [[[west, 35.2], [west + 0.5, 35.2], [west + 0.5, 35.5], [west, 35.2]]] } }) as unknown as Parameters<typeof warnedNow>[0][number];
    expect(warnedNow([a("Tornado Warning", -97.5)], box)).toBe(true);
    expect(warnedNow([a("Tornado Warning", -96)], box)).toBe(false);
    expect(warnedNow([a("Severe Thunderstorm Warning", -97.5)], box)).toBe(true);
    expect(warnedNow([a("Flood Warning", -97.5), a("Tornado Watch", -97.5)], box)).toBe(false);
  });
});
