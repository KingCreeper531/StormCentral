import { describe, expect, it } from "vitest";
import { COLS, fromPoint, POINTS, SIDE } from "../forecast-server/grid";
import { NONE } from "../forecast-server/load";
import type { Run } from "../forecast-server/store";
import { type Kind, kindsOf, NO_FORECAST } from "../src/lib/drive/kinds";
import { weatherAt } from "./weather";

const HOUR = 3_600_000;
const BEGAN = Date.UTC(2026, 11, 24, 6);
/** A place in Kansas, right on a point of the Blend's grid. */
const [I, J] = [1200, 800];
const HERE = fromPoint(I, J) as [number, number];

type Say = (hour: number, dx: number) => number;
/** A run that says the same everywhere, or by how many points east of the place. Values in the units they're kept in. */
function run(over: Record<string, Say | null>, began = BEGAN, hours = Array.from({ length: 48 }, (_, i) => i + 1)): Run {
  const calm: Record<string, Say | null> = { temp: () => 50, gust: () => 50, vis: () => 1600, rain1: () => 0, ice1: () => 0, pop1: () => 0, storm1: () => 0, "hrrr-gust": () => 50, "snow-chance": () => 0, "freezing-chance": () => 0, "sleet-chance": () => 0, "hrrr-vis": () => 1600, ...over };
  const unit: Record<string, number> = { temp: 0.1, gust: 0.1, vis: 10, rain1: 0.1, ice1: 0.1, pop1: 1, storm1: 1, "hrrr-gust": 0.1, "snow-chance": 1, "freezing-chance": 1, "sleet-chance": 1, "hrrr-vis": 10 };
  const fields = Object.keys(calm).filter((id) => calm[id]).map((id) => ({ id, unit: unit[id]!, hours }));
  let asked = 0;
  return {
    info: { began, loaded: began, fields },
    // Squares are numbered among the kept ones; which one is asked for is found by asking for them in the grid's order.
    square: async (id: string, k: number, steps: number) => {
      asked++;
      const { keptSquares } = await import("../forecast-server/grid");
      const square = keptSquares()[k]!;
      const col = (square % COLS) * SIDE;
      return Int16Array.from({ length: POINTS * steps }, (_, n) => calm[id]!(hours[n % steps]!, col + (Math.floor(n / steps) % SIDE) - I));
    },
    get asked() {
      return asked;
    },
  } as unknown as Run;
}
const kinds = async (over: Record<string, Say | null>, hour = 6): Promise<Kind[] | "unknown"> => {
  const bits = (await weatherAt([run(over)], [HERE])).kinds(0, BEGAN + hour * HOUR);
  return bits === NO_FORECAST ? "unknown" : kindsOf(bits);
};
const at = (hour: number, v: number, or = 0): Say => (h) => (h === hour ? v : or);

describe("the weather where somebody drives by", () => {
  it("goes by the measured rules: hours that are near", async () => {
    expect(await kinds({})).toEqual([]);
    expect(await kinds({ "freezing-chance": at(6, 20), "sleet-chance": at(6, 10) })).toEqual(["iceLikely"]);
    expect(await kinds({ "freezing-chance": at(6, 20), "sleet-chance": at(6, 9) })).toEqual([]);
    expect(await kinds({ "snow-chance": at(7, 50) })).toEqual(["snow"]);
    expect(await kinds({ "snow-chance": at(5, 20) })).toEqual(["someSnow"]);
    expect(await kinds({ "snow-chance": at(4, 90) })).toEqual([]);
    expect(await kinds({ "hrrr-vis": at(6, 79, 1600) })).toEqual(["fog"]);
    expect(await kinds({ vis: at(7, 79, 1600) })).toEqual([]);
    expect(await kinds({ gust: () => 157 })).toEqual(["gusts"]);
    expect(await kinds({ "hrrr-gust": () => 200 })).toEqual([]);
  });

  it("finds a little ice within 25 km, and no further", async () => {
    const east = (points: number): Say => (h, dx) => (h === 6 && dx === points ? 1 : 0);
    expect(await kinds({ ice1: east(10) })).toEqual(["icePossible"]);
    expect(await kinds({ ice1: east(11) })).toEqual([]);
  });

  it("looks for thunder around the place too, less far a day ahead, and for rain only there", async () => {
    const east = (points: number, v: number, hour: number): Say => (h, dx) => (h === hour && dx === points ? v : 0);
    expect(await kinds({ storm1: east(10, 15, 6) })).toEqual(["thunder"]);
    expect(await kinds({ storm1: east(11, 90, 6) })).toEqual([]);
    expect(await kinds({ storm1: east(5, 15, 30) }, 30)).toEqual(["thunder"]);
    expect(await kinds({ storm1: east(6, 90, 30) }, 30)).toEqual([]);
    expect(await kinds({ storm1: () => 14 })).toEqual([]);
    expect(await kinds({ rain1: at(6, 20) })).toEqual(["heavyRain"]);
    expect(await kinds({ rain1: at(6, 19), pop1: () => 60 })).toEqual(["rain"]);
    expect(await kinds({ rain1: at(30, 29) }, 30)).toEqual([]);
    expect(await kinds({ rain1: at(30, 30) }, 30)).toEqual(["heavyRain"]);
  });

  it("goes by the others a day ahead", async () => {
    expect(await kinds({ ice1: at(30, 3) }, 30)).toEqual(["iceLikely"]);
    expect(await kinds({ "freezing-chance": at(29, 20) }, 30)).toEqual(["icePossible"]);
    expect(await kinds({ vis: at(31, 70, 1600) }, 30)).toEqual(["fog"]);
    expect(await kinds({ "hrrr-vis": () => 10 }, 30)).toEqual([]);
  });

  it("says that it doesn't know, never that nothing is", async () => {
    for (const id of ["snow-chance", "freezing-chance", "sleet-chance", "vis", "gust"]) {
      expect(await kinds({ [id]: null }), id).toBe("unknown");
      expect(await kinds({ [id]: () => NONE }), id).toBe("unknown");
    }
    expect(await kinds({}, 60)).toBe("unknown");
    // Without the HRRR's two the rest still counts.
    expect(await kinds({ "hrrr-vis": null, "hrrr-gust": null, "snow-chance": () => 60 })).toEqual(["snow"]);
  });

  it("takes each hour from the newest run that has it, and every third hour's beside it", async () => {
    const newer = run({ "snow-chance": () => 60, vis: null }, BEGAN + 2 * HOUR, Array.from({ length: 36 }, (_, i) => i + 1));
    const older = run({ "snow-chance": () => 0 }, BEGAN, [...Array.from({ length: 36 }, (_, i) => i + 1), 39, 42, 45, 48]);
    const w = await weatherAt([newer, older], [HERE]);
    expect(kindsOf(w.kinds(0, BEGAN + 6 * HOUR))).toEqual(["snow"]);
    expect(kindsOf(w.kinds(0, BEGAN + 45 * HOUR))).toEqual([]);
    expect(w.kinds(0, BEGAN + 44 * HOUR)).toBe(0);
    expect(w.kinds(0, BEGAN + 50 * HOUR)).toBe(NO_FORECAST);
  });

  it("reads a square once, however many places are in it", async () => {
    const r = run({}) as Run & { asked: number };
    await weatherAt([r], [HERE, HERE, HERE]);
    const one = run({}) as Run & { asked: number };
    await weatherAt([one], [HERE]);
    expect(r.asked).toBe(one.asked);
  });
});
