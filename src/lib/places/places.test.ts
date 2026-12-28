import { gzipSync } from "node:zlib";
import type { Geometry, Position } from "geojson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeSquare, type SquareInput } from "./encode";
import { checksum, squareName, VERSION } from "./format";
import { aboutPeople, type Gap, insideArea, LIST_YEARS, type PlaceKind, placesIn } from "./places";
import { SHOWN_KINDS } from "./kinds";

const list = vi.hoisted(() => ({ SQUARES: {} as Record<string, string>, COUNTED: [] as [number, number, number, number][] }));
vi.mock("./squares", () => list);
const gaps = vi.hoisted(() => ({ MISSING: {} as Record<string, Gap[]>, BOXES: {} as Record<string, Record<string, string>> }));
vi.mock("./gaps", () => gaps);

/** What the server has, and what was asked of it. */
const files = new Map<string, Uint8Array<ArrayBuffer>>();
const asked: string[] = [];
type Answer = (url: string, init: RequestInit) => Response | undefined | Promise<Response | undefined>;
let instead: Answer = () => undefined;

function put(...squares: SquareInput[]) {
  for (const square of squares) {
    const { bytes, sum } = encodeSquare(square);
    const name = squareName(square.lat, square.lon);
    list.SQUARES[name] = sum;
    files.set(`/places/${name}.${sum}.bin`, Uint8Array.from(gzipSync(bytes)));
  }
}
/** The address of a square's file. */
const fileOf = (lat: number, lon: number) => `/places/${squareName(lat, lon)}.${list.SQUARES[squareName(lat, lon)]}.bin`;

beforeEach(async () => {
  for (const all of [list.SQUARES, gaps.MISSING, gaps.BOXES]) for (const name of Object.keys(all)) delete all[name];
  list.COUNTED.splice(0, Infinity, [-125, 24, -65, 50], [-180, 50, -129, 72], [170, 50, 180, 55]);
  files.clear();
  asked.length = 0;
  instead = () => undefined;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(url);
    const file = files.get(url);
    return (await instead(url, init)) ?? (file ? new Response(file) : new Response("Not Found", { status: 404 }));
  });
  (await import("./load")).forgetSquares();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const box = (w: number, s: number, e: number, n: number): Position[] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const polygon = (...rings: Position[][]): Geometry => ({ type: "Polygon", coordinates: rings });
const multi = (...polygons: Position[][][]): Geometry => ({ type: "MultiPolygon", coordinates: polygons });
const person = (lon: number, lat: number, people = 1) => ({ lon, lat, people });
const school = (lon: number, lat: number, name: string | null = "A school", kind: PlaceKind = "school") => ({ kind, name, lon, lat });
const people = async (shape: Geometry) => (await insideArea(shape))?.people;

describe("aboutPeople", () => {
  it("keeps two leading digits", () => {
    expect([0, 7, 57, 99, 100, 104, 105, 994, 995, 1_449, 1_450, 13_949, 184_999, 185_000, 1_861_432, 8_804_190].map(aboutPeople)).toEqual([
      0, 7, 57, 99, 100, 100, 110, 990, 1_000, 1_400, 1_500, 14_000, 180_000, 190_000, 1_900_000, 8_800_000,
    ]);
  });
  it("says nobody for what is no number of people", () => {
    expect([-5, NaN, Infinity].map(aboutPeople)).toEqual([0, 0, 0]);
  });
});

describe("the kinds", () => {
  it("have hospitals among them, and every list its years", () => {
    for (const kind of ["hospital", "emergencyHospital"] as const) expect(SHOWN_KINDS).toContain(kind);
    for (const kind of SHOWN_KINDS) expect(LIST_YEARS[kind]).toMatch(/^20\d\d(–20\d\d)?$/);
  });
});

describe("insideArea", () => {
  it("counts who lives and what is mapped inside", async () => {
    put({ lat: 35, lon: -98, people: [person(-97.4, 35.3, 1200), person(-97.41, 35.31, 34), person(-97.7, 35.3, 5000)], places: [school(-97.4123, 35.3456), school(-97.9, 35.3), school(-97.41, 35.3, null, "mobileHomes")] });
    expect(await insideArea(polygon(box(-97.5, 35.2, -97.3, 35.4)))).toEqual({
      people: 1234,
      places: [
        { id: "school:353456:-974123", kind: "school", name: "A school", lat: 35.3456, lon: -97.4123 },
        { id: "mobileHomes:353000:-974100", kind: "mobileHomes", name: null, lat: 35.3, lon: -97.41 },
      ],
      missing: [],
    });
    expect(asked).toEqual([fileOf(35, -98)]);
  });

  it("gives hospitals like every other kind", async () => {
    put({ lat: 35, lon: -98, places: [school(-97.4, 35.3, "General", "hospital"), school(-97.4, 35.3, "County", "emergencyHospital"), school(-97.4, 35.3)] });
    expect((await insideArea(polygon(box(-97.5, 35.2, -97.3, 35.4))))!.places.map((p) => p.kind).sort()).toEqual(["emergencyHospital", "hospital", "school"]);
    expect((await placesIn([-97.5, 35.2, -97.3, 35.4]))!.map((p) => p.kind).sort()).toEqual(["emergencyHospital", "hospital", "school"]);
  });

  it("counts a cell where its people live, not in its middle", async () => {
    // Both in the same cell, 97.4 to 97.395: most of them at its western end.
    put({ lat: 35, lon: -98, people: [person(-97.3998, 35.3012, 90), person(-97.3955, 35.3012, 10)] });
    expect(await people(polygon(box(-97.41, 35.29, -97.3985, 35.31)))).toBe(100);
    expect(await people(polygon(box(-97.3985, 35.29, -97.39, 35.31)))).toBe(0);
  });

  it("leaves holes out, and counts what lies in two polygons once", async () => {
    put({ lat: 35, lon: -98, people: [person(-97.5, 35.5, 1), person(-97.3, 35.5, 10), person(-97.1, 35.5, 100)], places: [school(-97.5, 35.5), school(-97.3, 35.5)] });
    const hole = box(-97.6, 35.4, -97.4, 35.6);
    expect(await people(polygon(box(-97.9, 35.1, -97.05, 35.9), hole))).toBe(110);
    expect(await people(multi([box(-97.9, 35.1, -97.2, 35.9), hole], [box(-97.35, 35.1, -97.05, 35.9)]))).toBe(110);
    // One polygon fills the other's hole.
    const both = await insideArea(multi([box(-97.9, 35.1, -97.2, 35.9), hole], [box(-97.55, 35.45, -97.25, 35.55)]));
    expect([both!.people, both!.places.length]).toEqual([11, 2]);
    // A hole that sticks out of its polygon takes nothing in.
    expect(await people(polygon(box(-97.55, 35.1, -97.2, 35.9), box(-97.4, 35.1, -97.0, 35.9)))).toBe(1);
  });

  it("agrees with a plain look at every cell, for ragged shapes over several squares", async () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const squares = [[35, -98], [35, -97], [36, -98], [36, -97]] as const;
    const everyone = squares.flatMap(([lat, lon]) => {
      // In the middle of a step, where the file keeps them exactly, and one to a cell.
      const mine = new Map(Array.from({ length: 4000 }, () => [Math.floor(random() * 40_000), person(0, 0, 1 + Math.floor(random() * 300))]));
      for (const [cell, p] of mine) {
        p.lon = lon + ((cell % 200) + (Math.floor(random() * 16) + 0.5) / 16) / 200;
        p.lat = lat + (Math.floor(cell / 200) + (Math.floor(random() * 16) + 0.5) / 16) / 200;
      }
      put({ lat, lon, people: [...mine.values()] });
      return [...mine.values()];
    });
    const { geometryContains } = await import("../geo");
    for (let n = 0; n < 12; n++) {
      const corners = 3 + Math.floor(random() * 20);
      const ring = Array.from({ length: corners }, (_, i): Position => {
        const [far, turn] = [0.2 + random() * 0.75, (i / corners) * 2 * Math.PI];
        return [-97 + far * Math.cos(turn), 36 + far * Math.sin(turn)];
      });
      // Open rings too: some sources leave the last point out.
      const shape = polygon(n % 2 ? [...ring, ring[0]!] : ring) as { type: "Polygon"; coordinates: number[][][] };
      expect(await people(shape)).toBe(everyone.reduce((sum, p) => sum + (geometryContains(shape, p) ? p.people : 0), 0));
    }
    expect(asked).toHaveLength(4);
  });

  it("goes over the date line, however the shape is written", async () => {
    put({ lat: 51, lon: 179, people: [person(179.6, 51.5, 1), person(179.2, 51.5, 1000)], places: [school(179.6, 51.5)] });
    put({ lat: 51, lon: -180, people: [person(-179.6, 51.5, 10), person(-179.2, 51.5, 1000)], places: [school(-179.6, 51.5)] });
    const shapes = {
      jumping: polygon([[179.5, 51.2], [-179.5, 51.2], [-179.5, 51.8], [179.5, 51.8], [179.5, 51.2]]),
      "past 180": polygon(box(179.5, 51.2, 180.5, 51.8)),
      "past -180": polygon(box(-180.5, 51.2, -179.5, 51.8)),
      "cut in two": multi([box(179.5, 51.2, 180, 51.8)], [box(-180, 51.2, -179.5, 51.8)]),
    };
    for (const [how, shape] of Object.entries(shapes)) {
      const answer = await insideArea(shape);
      expect([answer?.people, answer?.places.map((p) => p.lon).sort()], how).toEqual([11, [-179.6, 179.6]]);
    }
    // With a hole written on the other side.
    expect(await people(polygon(box(179.5, 51.2, 180.5, 51.8), box(-179.7, 51.4, -179.55, 51.6)))).toBe(1);
    expect(asked).toHaveLength(2);
  });

  it("only gets the squares the shape reaches into, not those it touches or passes by", async () => {
    for (const lat of [35, 36, 37]) for (const lon of [-99, -98, -97]) put({ lat, lon, people: [person(lon + 0.5, lat + 0.5)] });
    // Exactly one square, along all four sides.
    expect(await people(polygon(box(-98, 36, -97, 37)))).toBe(1);
    expect(asked).toEqual([fileOf(36, -98)]);
    // A strip across nine squares runs through five of them.
    asked.length = 0;
    expect(await people(polygon([[-98.6, 35.1], [-98.5, 35.1], [-96.1, 37.5], [-96.1, 37.6]]))).toBe(0);
    expect(asked.sort()).toEqual([fileOf(35, -98), fileOf(35, -99), fileOf(36, -97), fileOf(37, -97)]);
    // One of the eight around it, and not the ninth, which is all in the hole.
    for (const name of Object.keys(list.SQUARES)) if (!["35_-98", "36_-98"].includes(name)) delete list.SQUARES[name];
    (await import("./load")).forgetSquares();
    asked.length = 0;
    expect(await people(polygon(box(-98.6, 35.4, -96.4, 37.6), box(-98.2, 35.8, -96.8, 37.2)))).toBe(1);
    expect(asked).toEqual([fileOf(35, -98)]);
  });

  it("counts nobody in a square without a file, and says nothing where nobody was counted", async () => {
    put({ lat: 29, lon: -91, people: [person(-90.5, 29.5, 40)] });
    expect(await people(polygon(box(-91, 28.5, -90, 30)))).toBe(40);
    expect(await insideArea(polygon(box(-90.8, 27.2, -90.2, 27.8)))).toEqual({ people: 0, places: [], missing: [] });
    // Guam, which has places but no count, Berlin, and half of a shape past the edge.
    put({ lat: 13, lon: 144, places: [school(144.8, 13.5)] });
    expect(await placesIn([144.6, 13.2, 145, 13.7])).toHaveLength(1);
    for (const shape of [box(144.6, 13.2, 145, 13.7), box(13.1, 52.3, 13.7, 52.7), box(-65.5, 40.2, -64.5, 40.8)]) expect(await insideArea(polygon(shape))).toBeNull();
    // Before the files are made there is no answer either.
    list.COUNTED.length = 0;
    delete list.SQUARES["29_-91"];
    expect(await insideArea(polygon(box(-90.8, 29.2, -90.2, 29.8)))).toBeNull();
    expect(await placesIn([-90.8, 29.2, -90.2, 29.8])).toBeNull();
  });

  it("says which lists are missing where the people inside live", async () => {
    gaps.MISSING.MI = ["assistedLiving"];
    gaps.MISSING.PR = ["assistedLiving", "mobileHomes", "privateSchools"];
    // All of one square is Michigan's, and in the other one box of a twentieth of a degree, the third from the west in the second row.
    gaps.BOXES["42_-86"] = { MI: "" };
    gaps.BOXES["41_-86"] = { MI: (1n << BigInt(399 - 22)).toString(16).padStart(100, "0") };
    gaps.BOXES["26_-81"] = { PR: "" };
    put({ lat: 42, lon: -86, people: [person(-85.5, 42.5, 100)] }, { lat: 26, lon: -81, people: [person(-80.5, 26.4)] });
    put({ lat: 41, lon: -86, people: [person(-85.875, 41.075, 5), person(-85.875, 41.025, 600), person(-85.825, 41.075, 600), person(-85.925, 41.075, 600)] });
    const missing = async (w: number, s: number, e: number, n: number) => (await insideArea(polygon(box(w, s, e, n))))!.missing;
    expect(await missing(-85.6, 42.4, -85.4, 42.6)).toEqual(["assistedLiving"]);
    expect(await missing(-85.9, 41.05, -85.85, 41.1)).toEqual(["assistedLiving"]);
    expect(await missing(-85.9, 41.0, -85.85, 41.05)).toEqual([]);
    expect(await missing(-85.85, 41.05, -85.8, 41.1)).toEqual([]);
    expect(await missing(-85.95, 41.05, -85.9, 41.1)).toEqual([]);
    expect(await missing(-80.6, 26.3, -80.4, 26.5)).toEqual(["assistedLiving", "mobileHomes", "privateSchools"]);
    // A handful over the border don't count, and more do. Nobody inside: nothing to say.
    expect(await missing(-85.95, 41.0, -85.8, 41.1)).toEqual([]);
    expect(await missing(-85.95, 41.0, -85.4, 42.6)).toEqual(["assistedLiving"]);
    expect(await missing(-85.3, 42.1, -85.2, 42.2)).toEqual([]);
  });

  it("needs at most six files", async () => {
    for (const lat of [35, 36]) for (const lon of [-100, -99, -98, -97]) put({ lat, lon, people: [person(lon + 0.5, lat + 0.5)] });
    expect(await people(polygon(box(-99.9, 35.1, -97.1, 36.9)))).toBe(6);
    asked.length = 0;
    expect(await insideArea(polygon(box(-99.9, 35.1, -96.9, 36.9)))).toBeNull();
    expect(asked).toEqual([]);
  });

  it("has no answer without a shape that has an area", async () => {
    put({ lat: 35, lon: -98, people: [person(-97.5, 35.5)] });
    const none: (Geometry | null | undefined)[] = [
      null,
      undefined,
      { type: "Point", coordinates: [-97.5, 35.5] },
      { type: "LineString", coordinates: box(-98, 35, -97, 36) },
      { type: "GeometryCollection", geometries: [] },
      polygon(),
      multi(),
      polygon([]),
      polygon([[-97.5, 35.5]]),
      polygon([[-97.9, 35.1], [-97.1, 35.9], [-97.9, 35.1]]),
      polygon([[-97.9, 35.1], [NaN, 35.1], [-97.1, 35.9]]),
      polygon([[-97.9, 35.1], [], [-97.1, 35.9]]),
      polygon(box(35, -98, 36, -97)),
      // The whole earth, and a ring around the pole.
      polygon(box(-180, -90, 180, 90)),
      polygon([[-170, 60], [-50, 60], [70, 60], [170, 60]]),
      { type: "Polygon" } as unknown as Geometry,
      {} as Geometry,
    ];
    for (const shape of none) expect(await insideArea(shape), JSON.stringify(shape)).toBeNull();
    expect(asked).toEqual([]);
    // A sliver beside a real polygon doesn't matter.
    expect(await people(multi([box(-97.9, 35.1, -97.1, 35.9)], [[[-97, 35], [-97, 35.1], [-97, 35]]]))).toBe(1);
  });

  it("gets a file once, also when two ask at the same time, and keeps it", async () => {
    put({ lat: 35, lon: -98, people: [person(-97.5, 35.5)] });
    const shape = polygon(box(-97.9, 35.1, -97.1, 35.9));
    expect(asked).toEqual([]);
    expect(await Promise.all([people(shape), people(shape), placesIn([-97.9, 35.1, -97.1, 35.9])])).toEqual([1, 1, []]);
    expect(await people(shape)).toBe(1);
    expect(asked).toHaveLength(1);
  });
});

describe("a file that doesn't come right", () => {
  const shape = polygon(box(-97.9, 35.1, -96.1, 35.9));
  beforeEach(() => {
    put({ lat: 35, lon: -98, people: [person(-97.5, 35.5, 5)] }, { lat: 35, lon: -97, people: [person(-96.5, 35.5, 7)] });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  });
  /** Runs the clock until the answer is there. Unzipping takes real time, so it goes in steps. */
  const settle = async <T>(answer: Promise<T>) => {
    let done = false;
    void answer.finally(() => (done = true));
    while (!done) {
      await vi.advanceTimersByTimeAsync(500);
      await new Promise((next) => setImmediate(next));
    }
    return answer;
  };

  it("leaves no answer at all, not half of one", async () => {
    instead = (url) => (url === fileOf(35, -97) ? new Response("", { status: 503 }) : undefined);
    expect(await settle(insideArea(shape))).toBeNull();
    expect(await settle(placesIn([-97.9, 35.1, -96.1, 35.9]))).toBeNull();
    // Next time it may be there.
    instead = () => undefined;
    expect((await settle(insideArea(shape)))!.people).toBe(12);
  });

  it("is asked for again, past the browser's own copy", async () => {
    const how: unknown[] = [];
    instead = (url, init) => {
      if (url !== fileOf(35, -97)) return undefined;
      how.push(init.cache);
      if (how.length === 1) throw new TypeError("Failed to fetch");
      return how.length === 2 ? new Response(files.get(url)!.slice(0, -20)) : undefined;
    };
    expect((await settle(insideArea(shape)))!.people).toBe(12);
    expect(how).toEqual(["default", "reload", "reload"]);
  });

  const silent: Answer = (_, { signal }) => new Promise((_done, fail) => signal!.addEventListener("abort", () => fail(signal!.reason)));

  it("comes with a second request in time for whoever waits 20 seconds, when the first is lost", async () => {
    // Not zipped: unzipping takes real time, and the clock here is a fast one.
    const plain = new Map([-98, -97].map((lon) => [fileOf(35, lon), encodeSquare({ lat: 35, lon, people: [person(lon + 0.5, 35.5, lon === -98 ? 5 : 7)] }).bytes]));
    for (const lost of [1, 2]) {
      (await import("./load")).forgetSquares();
      let first = 0;
      instead = (url, init) => (url === fileOf(35, -97) && first++ < lost ? silent(url, init) : new Response(plain.get(url)));
      const tooLong = new AbortController();
      setTimeout(() => tooLong.abort(), 20_000);
      expect((await settle(insideArea(shape, tooLong.signal)))?.people, `${lost} lost`).toBe(12);
    }
  });

  it("is waited for as long as it comes in, however slowly", async () => {
    instead = (url, { signal }) => {
      if (url !== fileOf(35, -97)) return undefined;
      const bytes = files.get(url)!;
      let at = 0;
      return new Response(
        new ReadableStream<Uint8Array>({
          async pull(to) {
            await new Promise((next) => setTimeout(next, 4_000));
            if (signal!.aborted) return to.error(signal!.reason);
            if (at >= bytes.length) return to.close();
            to.enqueue(bytes.slice(at, (at += Math.ceil(bytes.length / 3))));
          },
        }),
      );
    };
    expect((await settle(insideArea(shape)))?.people).toBe(12);
    expect(asked).toHaveLength(2);
  });

  it("isn't waited for longer than 20 seconds or so when the server says nothing", async () => {
    instead = silent;
    let waited = 0;
    const answer = insideArea(shape).finally(() => clearInterval(clock));
    const clock = setInterval(() => (waited += 1), 1000);
    expect(await settle(answer)).toBeNull();
    expect(waited).toBeGreaterThan(15);
    expect(waited).toBeLessThan(25);
  });

  it("isn't asked for again when the server doesn't have it", async () => {
    files.delete(fileOf(35, -97));
    expect(await settle(insideArea(shape))).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it.each([VERSION - 1, VERSION + 1])("gives no answer when it is of version %i, though it is the one on the list", async (version) => {
    const { bytes } = encodeSquare({ lat: 35, lon: -97, people: [person(-96.5, 35.5, 7)], places: [school(-96.5, 35.5)] });
    bytes[2] = version;
    list.SQUARES[squareName(35, -97)] = checksum(bytes);
    files.set(fileOf(35, -97), Uint8Array.from(gzipSync(bytes)));
    expect(await settle(insideArea(shape))).toBeNull();
    expect(await settle(placesIn([-97.9, 35.1, -96.1, 35.9]))).toBeNull();
    // The squares beside it have theirs.
    expect((await settle(insideArea(polygon(box(-97.9, 35.1, -97.1, 35.9)))))!.people).toBe(5);
  });

  it("may have been unzipped on its way, but never be another file or a web page", async () => {
    const { bytes } = encodeSquare({ lat: 35, lon: -97, people: [person(-96.5, 35.5, 7)] });
    instead = (url) => (url === fileOf(35, -97) ? new Response(bytes) : undefined);
    expect((await settle(insideArea(shape)))!.people).toBe(12);
    const { forgetSquares } = await import("./load");
    for (const wrong of [files.get(fileOf(35, -98))!, "<!doctype html><title>Sign in to the Wi-Fi</title>", ""]) {
      forgetSquares();
      instead = (url) => (url === fileOf(35, -97) ? new Response(wrong) : undefined);
      expect(await settle(insideArea(shape))).toBeNull();
    }
  });
});

describe("cancelling", () => {
  const shape = polygon(box(-97.9, 35.1, -97.1, 35.9));
  /** Lets each request hang until it is let go, and says whether it was stopped. */
  function hang() {
    const seen: AbortSignal[] = [];
    let go = () => {};
    const gate = new Promise<void>((done) => (go = done));
    instead = async (_, { signal }) => {
      seen.push(signal!);
      await Promise.race([gate, new Promise((_done, fail) => signal!.addEventListener("abort", () => fail(signal!.reason)))]);
      return undefined;
    };
    return { seen, go: () => go() };
  }
  beforeEach(() => put({ lat: 35, lon: -98, people: [person(-97.5, 35.5)] }));

  it("stops the download, and doesn't ask at all when it comes first", async () => {
    expect(await insideArea(shape, AbortSignal.abort())).toBeNull();
    expect(await placesIn([-97.9, 35.1, -97.1, 35.9], AbortSignal.abort())).toBeNull();
    expect(asked).toEqual([]);
    const { seen } = hang();
    const stop = new AbortController();
    const answer = insideArea(shape, stop.signal);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    stop.abort();
    expect(await answer).toBeNull();
    expect(seen[0]!.aborted).toBe(true);
    // The next one starts anew.
    instead = () => undefined;
    expect(await people(shape)).toBe(1);
  });

  it("goes on loading while someone else waits for the same file", async () => {
    const { seen, go } = hang();
    const stop = new AbortController();
    const first = insideArea(shape, stop.signal);
    const second = insideArea(shape, new AbortController().signal);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    stop.abort();
    expect(await first).toBeNull();
    expect(seen[0]!.aborted).toBe(false);
    go();
    expect((await second)!.people).toBe(1);
    expect(asked).toHaveLength(1);
  });
});

describe("placesIn", () => {
  it("gives the places in the view, over the date line too", async () => {
    put({ lat: 35, lon: -98, places: [school(-97.4, 35.3, "In"), school(-97.6, 35.3, "Out")] }, { lat: 35, lon: -97, places: [school(-96.9, 35.3, "Next")] });
    expect((await placesIn([-97.5, 35.2, -96.8, 35.4]))!.map((p) => p.name)).toEqual(["In", "Next"]);
    put({ lat: 51, lon: 179, places: [school(179.6, 51.5, "West")] }, { lat: 51, lon: -180, places: [school(-179.6, 51.5, "East")] });
    for (const [w, e] of [[179.5, -179.5], [179.5, 180.5], [-180.5, -179.5]] as const) expect((await placesIn([w, 51, e, 52]))!.map((p) => p.name), `${w}`).toEqual(["West", "East"]);
  });

  it("is empty where no square is listed, and gives up when there are too many", async () => {
    expect(await placesIn([-97.5, 35.2, -96.8, 35.4])).toEqual([]);
    for (const lat of [35, 36, 37]) for (const lon of [-100, -99, -98, -97, -96]) put({ lat, lon, places: [school(lon + 0.5, lat + 0.5)] });
    expect(await placesIn([-99.9, 35.1, -96.1, 37.9])).toHaveLength(12);
    expect(await placesIn([-99.9, 35.1, -95.1, 37.9])).toBeNull();
    expect(await placesIn([-180, -85, 180, 85])).toBeNull();
    expect(await placesIn([NaN, 35, -97, 36])).toBeNull();
  });
});
