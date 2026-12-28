import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { isFlood, readForDams, wetsRoads } from "../surge/when";
import { BESIDE, type Crossing, crossingsIn, crossingWords, inFloods, MOST_MARKS, OFTEN, OFTEN_OR_NOT, SOMETIMES, touches } from "./crossings";
import { CROSSINGS_FILES, CROSSINGS_SIDE } from "./crossings-file";

const basse: Crossing = { lon: -98.4834, lat: 29.4901, road: "Basse Rd", creek: "Olmos Creek", rate: SOMETIMES };
const box = (w: number, s: number, e: number, n: number) => ({ geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const VIEW = { west: -99, south: 29, east: -98, north: 30 };
afterEach(() => vi.unstubAllGlobals());

describe("which are marked", () => {
  it("only inside an open flood warning or watch, and in view", () => {
    expect(inFloods([basse], [box(-98.6, 29.4, -98.4, 29.6)], VIEW)).toEqual([basse]);
    expect(inFloods([basse], [box(-98.4, 29.4, -98.2, 29.6)], VIEW)).toEqual([]);
    expect(inFloods([basse], [], VIEW)).toEqual([]);
    expect(inFloods([basse], [{ geometry: null }], VIEW)).toEqual([]);
    expect(inFloods([basse], [box(-98.6, 29.4, -98.4, 29.6)], { ...VIEW, north: 29.2 })).toEqual([]);
    expect(["Flood Warning", "Flash Flood Warning", "Flood Watch", "Flash Flood Watch", "Flood Advisory", "Coastal Flood Warning", "Tornado Warning"].filter((event) => isFlood({ event }))).toHaveLength(4);
    expect(["Flood Watch", "Coastal Flood Warning", "Coastal Flood Watch", "Coastal Flood Advisory", "Storm Surge Warning"].filter((event) => wetsRoads({ event }))).toEqual(["Flood Watch", "Coastal Flood Warning"]);
    expect(["Flood Watch", "Evacuation Immediate", "Civil Emergency Message", "Local Area Emergency", "Civil Danger Warning", "Child Abduction Emergency", "Tornado Warning"].filter((event) => readForDams({ event }))).toHaveLength(5);
  });
  it("not all of very many: the worst, then the nearest to the middle", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...basse, lon: -98.9 + i * 0.004, rate: i % 50 ? SOMETIMES : OFTEN }));
    const shown = inFloods(many, [box(-99, 29, -98, 30)], VIEW);
    expect(shown).toHaveLength(MOST_MARKS);
    expect(shown.slice(0, 4).every((c) => c.rate === OFTEN)).toBe(true);
    expect(Math.abs(shown[4]!.lon + 98.5)).toBeLessThan(0.01);
  });
  it("of two that would touch the worse one stays, and closer in both are there", () => {
    const two = [basse, { ...basse, lon: basse.lon + 0.002, rate: OFTEN }];
    const flood = [box(-99, 29, -98, 30)];
    expect(inFloods(two, flood, VIEW, 0.004).map((c) => c.rate)).toEqual([OFTEN]);
    expect(inFloods(two, flood, VIEW, 0.001)).toHaveLength(2);
  });
  it("a warning around the whole picture touches it too, one beside it doesn't", () => {
    expect(touches(box(-120, 20, -80, 40), VIEW)).toBe(true);
    expect(touches(box(-98.6, 29.4, -98.4, 29.6), VIEW)).toBe(true);
    expect(touches(box(-97, 29, -96, 30), VIEW)).toBe(false);
  });
});

it("the words follow the rating, and never call a road that floods once in ten years one that floods often", () => {
  const t = translator("en");
  const say = (over: Partial<Crossing>, lang = t) => crossingWords({ ...basse, ...over }, lang);
  expect(say({})).toBe("Goes under water in some floods: Basse Rd at Olmos Creek");
  expect(say({ rate: OFTEN })).toBe("Goes under water more often than every 3 years: Basse Rd at Olmos Creek");
  expect(say({ rate: OFTEN_OR_NOT })).toBe("Goes under water every few years or more often: Basse Rd at Olmos Creek");
  expect(say({ rate: BESIDE })).toBe("The road beside the bridge goes under water in some floods: Basse Rd at Olmos Creek");
  expect(say({ creek: "" })).toBe("Goes under water in some floods: Basse Rd");
  expect(say({ road: "" })).toBe("Goes under water in some floods: a road at Olmos Creek");
  expect(say({ road: "", creek: "" })).toBe("Goes under water in some floods: this crossing");
  expect(say({}, translator("es"))).toBe("Se inunda en algunas crecidas: Basse Rd en Olmos Creek");
});

describe("the lists", () => {
  const read = (name: string) => JSON.parse(readFileSync(`public/water/crossings.${name}.json`, "utf8")) as [number, number, string, string, number][];
  it("are all there under their names, each crossing in its own square", () => {
    expect(readdirSync("public/water").filter((f) => f.startsWith("crossings.")).sort()).toEqual(Object.values(CROSSINGS_FILES).map((n) => `crossings.${n}.json`).sort());
    let n = 0;
    for (const [square, name] of Object.entries(CROSSINGS_FILES)) {
      for (const [lon, lat, road, creek, rate] of read(name)) {
        n++;
        if (`${Math.floor(lon / CROSSINGS_SIDE)},${Math.floor(lat / CROSSINGS_SIDE)}` !== square || typeof road !== "string" || typeof creek !== "string" || ![1, 2, 3, 4].includes(rate)) throw new Error(`${name}: ${lon} ${lat}`);
      }
    }
    expect(n).toBeGreaterThan(12_000);
  });
  it("a view loads only its own squares, each once, and asks again after a failure", async () => {
    let up = false;
    const fetched = vi.fn(async (url: string) => (up ? new Response(readFileSync(`public${url}`)) : new Response(null, { status: 404 })));
    vi.stubGlobal("fetch", fetched);
    await expect(crossingsIn(VIEW)).rejects.toThrow();
    up = true;
    const got = await crossingsIn(VIEW);
    await crossingsIn(VIEW);
    expect(got).toContainEqual(basse);
    expect(new Set(fetched.mock.calls.map(([url]) => url)).size).toBe(1);
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});
