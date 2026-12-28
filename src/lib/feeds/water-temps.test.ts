import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WATER_KM, waterGauge, waterOf, type WaterGauge } from "../science/water-gauges";
import { haversineKm } from "../geo";
import { WATER_GAUGES } from "./water-gauges-data";
import { gaugesNear, leftOut, parseWaterTemps } from "./water-temps";

/** The Iowa Environmental Mesonet's answer of December 24, 2026, around Baltimore and Atlanta, and some gauges that send nonsense. */
const RAW = JSON.parse(readFileSync(join(__dirname, "__fixtures__/water-temps.json"), "utf8")) as Parameters<typeof parseWaterTemps>[0];
const NOW = Date.UTC(2026, 11, 24, 11);
const known = new Map(Object.entries(WATER_GAUGES).flatMap(([kind, l]) => l.split("|").map((x) => [x.split(" ")[0]!, { name: x.slice(x.indexOf(" ") + 1), kind: (kind || null) as WaterGauge["kind"] }] as const)));

describe("the list of gauges that work", () => {
  it("has a name for each, once, and no wells", () => {
    const all = Object.values(WATER_GAUGES).flatMap((l) => l.split("|"));
    expect(all.length).toBeGreaterThan(1500);
    expect(new Set(all.map((x) => x.split(" ")[0])).size).toBe(all.length);
    expect(all.filter((x) => !/^[A-Z0-9]{3,8} \S/.test(x) || /\bwell\b|&amp;/i.test(x))).toEqual([]);
  });
  it("none lies more than 10 km from where the river service has it: another region's water would be given", () => {
    // By number: where its values come with, and the river service's place (research/water-gauges/names.mjs). It doesn't have all.
    const places = JSON.parse(readFileSync(join(__dirname, "__fixtures__/water-gauge-places.json"), "utf8")) as Record<string, [number, number, number, number]>;
    const compared = [...known.keys()].filter((id) => places[id]);
    expect(compared.length).toBeGreaterThan(1200);
    expect(compared.filter((id) => haversineKm({ lat: places[id]![0], lon: places[id]![1] }, { lat: places[id]![2], lon: places[id]![3] }) > 10)).toEqual([]);
    // "Pole Bridge Creek", 334 km apart, and "Troy", 170.
    for (const id of ["PBCG1", "TRXP1"]) expect(known.has(id)).toBe(false);
  });
});

describe("the answer with all temperatures", () => {
  const all = parseWaterTemps(RAW, known);
  it("only counts for gauges known to work, and for water", () => {
    expect(all.length).toBeGreaterThan(20);
    expect(all.length).toBeLessThan(RAW.data!.length);
    expect(all.every((g) => g.tempC >= -1 && g.tempC <= 40)).toBe(true);
    const one = { ...RAW.data!.find((x) => x.station === all[0]!.id)! };
    const read = (over: object) => parseWaterTemps({ data: [{ ...one, ...over }] }, known);
    expect(read({ value: 50 })[0]).toMatchObject({ tempC: 10, at: Date.parse(one.utc_valid!) });
    for (const bad of [{ value: -146.2 }, { value: null }, { value: 126 }, { value: 14 }, { utc_valid: "" }, { station: "ZZZZ9" }, { lat: undefined }]) expect(read(bad)).toEqual([]);
    expect(() => parseWaterTemps({} as never, known)).toThrow();
  });
  it("says where the others are, which USGS may list as well", () => {
    const out = leftOut(RAW, all);
    expect(out.length).toBe(RAW.data!.length - all.length);
    const [good, unknown] = [RAW.data!.find((x) => x.station === all[0]!.id)!, { ...RAW.data![0]!, station: "ZZZZ9", lat: 1, lon: 2 }];
    const data = { data: [good, unknown, { ...good, value: 180_030, lat: 3, lon: 4 }] };
    expect(leftOut({ data: [data.data[1]!, data.data[2]!] }, [])).toEqual([{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }]);
    expect(leftOut({ data: [good, unknown] }, all)).toEqual([{ lat: 1, lon: 2 }]);
  });
  it("gives a place the nearest three and the nearest of each kind", () => {
    const near = gaugesNear(all, { lat: 39.28, lon: -76.6 });
    expect(near.length).toBeGreaterThanOrEqual(3);
    expect(near.every((g, i) => g.km <= WATER_KM && (!i || g.km >= near[i - 1]!.km) && !("lat" in g))).toBe(true);
    expect(gaugesNear(all, { lat: 45, lon: -100 })).toEqual([]);
  });
});

describe("the gauge a place goes by", () => {
  const g = (id: string, km: number, kind: WaterGauge["kind"], hours = 1): WaterGauge => ({ id, name: id, km, kind, tempC: 8, at: NOW - hours * 3_600_000 });
  const pick = (place: string, ...list: WaterGauge[]) => waterGauge(list, place, NOW)?.id ?? null;
  it("is the nearest, or of the place's own water when that's near too", () => {
    const [river, lake, sea] = [g("river", 4, "river"), g("lake", 20, "lake"), g("sea", 40, "salt")];
    expect(pick("Norman, OK", sea, lake, river)).toBe("river");
    expect(pick("Lake Tahoe, CA", river, lake, sea)).toBe("lake");
    expect(pick("Virginia Beach, VA", river, lake, sea)).toBe("river"); // the sea's is too far to go before it
    expect(pick("Norman, OK", sea)).toBe("sea");
    expect([waterOf("Salt Lake City, UT"), waterOf("Myrtle Beach, SC"), waterOf("Norman, Lake County")]).toEqual(["lake", "salt", null]);
  });
  it("isn't one whose value is hours old, or too far away", () => {
    expect(pick("Norman, OK", g("old", 2, "river", 7), g("new", 9, "river"))).toBe("new");
    expect(pick("Norman, OK", g("far", 66, "river"))).toBeNull();
    expect(waterGauge(undefined, "Norman, OK", NOW)).toBeNull();
  });
});

describe("the feed", () => {
  afterEach(() => void (vi.useRealTimers(), vi.unstubAllGlobals()));
  it("asks once for everybody, and again after 40 minutes", async () => {
    vi.resetModules();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const ask = vi.fn(async () => new Response(JSON.stringify(RAW)));
    vi.stubGlobal("fetch", ask);
    const { waterTempsFeed } = await import("./water-temps");
    const at = (lat: string, lon: string) => waterTempsFeed.load(new URLSearchParams({ lat, lon }));
    expect((await at("39.28", "-76.6")).gauges.length).toBeGreaterThan(2);
    const { leftOut: out } = await at("39.28", "-76.6");
    expect(out!.length).toBeGreaterThan(0);
    expect((await at("33.75", "-84.39")).gauges.length).toBeGreaterThan(2);
    expect(ask).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + 41 * 60_000);
    await at("39.28", "-76.6");
    expect(ask).toHaveBeenCalledTimes(2);
    await expect(waterTempsFeed.load(new URLSearchParams())).rejects.toMatchObject({ status: 400 });
  });
});
