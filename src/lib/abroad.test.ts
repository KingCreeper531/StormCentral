import { beforeAll, describe, expect, it, vi } from "vitest";
import { allAsked, knownAbroad, nearAlerts, neighboursInReach } from "./abroad";
import type { WeatherAlert } from "./api/types";
import { loadOutline } from "./us-outline";

beforeAll(loadOutline);

const MILES_100 = 160.9;
const P = {
  toronto: { lat: 43.7, lon: -79.4 }, windsor: { lat: 42.31, lon: -83.04 }, vancouver: { lat: 49.28, lon: -123.12 }, edmonton: { lat: 53.55, lon: -113.49 },
  detroit: { lat: 42.33, lon: -83.05 }, buffalo: { lat: 42.89, lon: -78.88 },
  tijuana: { lat: 32.52, lon: -117.03 }, juarez: { lat: 31.69, lon: -106.42 }, matamoros: { lat: 25.87, lon: -97.5 }, sanDiego: { lat: 32.72, lon: -117.16 }, elPaso: { lat: 31.76, lon: -106.49 },
  miami: { lat: 25.76, lon: -80.19 }, keyWest: { lat: 24.56, lon: -81.78 }, saintThomas: { lat: 18.34, lon: -64.93 }, mayaguez: { lat: 18.2, lon: -67.14 },
  norman: { lat: 35.22, lon: -97.44 }, houston: { lat: 29.76, lon: -95.37 }, newOrleans: { lat: 29.95, lon: -90.07 }, losAngeles: { lat: 34.05, lon: -118.24 }, newYork: { lat: 40.71, lon: -74.01 }, tampa: { lat: 27.95, lon: -82.46 }, honolulu: { lat: 21.31, lon: -157.86 }, guam: { lat: 13.46, lon: 144.79 },
};

describe("neighboursInReach", () => {
  const reach = (p: { lat: number; lon: number }) => neighboursInReach(p, MILES_100);
  it("finds Canada from both sides of the border", () => {
    for (const k of ["toronto", "windsor", "vancouver", "edmonton", "detroit", "buffalo"] as const) expect([k, reach(P[k])]).toEqual([k, { canada: true, others: false }]);
  });
  it("finds Mexico from both sides", () => {
    for (const k of ["tijuana", "juarez", "matamoros", "sanDiego", "elPaso"] as const) expect([k, reach(P[k])]).toEqual([k, { canada: false, others: true }]);
  });
  it("finds the islands from Florida, Puerto Rico and the Virgin Islands", () => {
    for (const k of ["miami", "keyWest", "saintThomas", "mayaguez"] as const) expect([k, reach(P[k])]).toEqual([k, { canada: false, others: true }]);
  });
  it("finds neither inside the country or at its other coasts", () => {
    for (const k of ["norman", "houston", "newOrleans", "losAngeles", "newYork", "tampa", "honolulu", "guam"] as const) expect([k, reach(P[k])]).toEqual([k, { canada: false, others: false }]);
  });
});

/** A square of about 11 km around a point. */
const over = ({ lat, lon }: { lat: number; lon: number }) => ({ type: "Polygon" as const, coordinates: [[[lon - 0.07, lat - 0.05], [lon + 0.07, lat - 0.05], [lon + 0.07, lat + 0.05], [lon - 0.07, lat + 0.05], [lon - 0.07, lat - 0.05]]] });
const alert = (id: string, rank: number, geometry: WeatherAlert["geometry"], source: WeatherAlert["source"] = "nws") => ({ id, event: id, rank, geometry, source, tags: [] as string[] }) as unknown as WeatherAlert;
const names = (alerts: WeatherAlert[], at: { lat: number; lon: number }, here: WeatherAlert[] = []) => nearAlerts(alerts, here, at, MILES_100).map((n) => `${n.alert.id}${n.inside ? " (over it)" : ""}`);

describe("the warnings nearby, on both sides of the border", () => {
  const statement = alert("Special Weather Statement", 10, over(P.toronto), "eccc");
  const us = alert("Tornado Warning", 100, over(P.buffalo));

  it("has a mild Canadian alert over the place first, before a stronger US one some way off", () => {
    expect(names([us, statement], P.toronto)).toEqual(["Special Weather Statement (over it)", "Tornado Warning"]);
  });
  it("has one that's near a place but not over it, on either side", () => {
    expect(names([statement], { lat: 43.26, lon: -79.87 })).toEqual(["Special Weather Statement"]);
    expect(names([statement], P.buffalo)).toEqual(["Special Weather Statement"]);
  });
  it("has a tornado that is there before a flash flood emergency over the same place, but not one that's elsewhere", () => {
    const flood = { ...alert("Flash Flood Warning", 120, over(P.buffalo)), tags: ["FLASH FLOOD EMERGENCY"] };
    const tornado = { ...us, tags: ["OBSERVED"] };
    expect(names([flood, tornado], P.buffalo)).toEqual(["Tornado Warning (over it)", "Flash Flood Warning (over it)"]);
    expect(names([flood, us], P.buffalo)).toEqual(["Flash Flood Warning (over it)", "Tornado Warning (over it)"]);
    expect(names([flood, { ...tornado, geometry: over({ lat: 43.3, lon: -78.88 }) }], P.buffalo)).toEqual(["Flash Flood Warning (over it)", "Tornado Warning"]);
  });
  it("is empty without any, or with one too far off", () => {
    expect(names([], P.toronto)).toEqual([]);
    expect(names([alert("Snowfall Warning", 40, over(P.vancouver), "eccc")], P.toronto)).toEqual([]);
  });
  it("keeps the place's own alerts that have no shape", () => {
    expect(names([us], P.buffalo, [alert("Wind Advisory", 20, null), us])).toEqual(["Tornado Warning (over it)", "Wind Advisory (over it)"]);
  });
});

describe("knownAbroad", () => {
  it("knows Alaska's panhandle from the Canada behind it", async () => {
    const alaska = { juneau: [58.3, -134.42], sitka: [57.05, -135.33], ketchikan: [55.34, -131.65], skagway: [59.46, -135.31], haines: [59.24, -135.44], yakutat: [59.55, -139.73], wrangell: [56.47, -132.38], petersburg: [56.81, -132.96], craig: [55.48, -133.15], gustavus: [58.41, -135.74], metlakatla: [55.13, -131.57], hoonah: [58.11, -135.44], hyder: [55.92, -130.03], anchorage: [61.22, -149.9] };
    const canada = { whitehorse: [60.72, -135.06], atlin: [59.58, -133.7], hainesJunction: [60.75, -137.51], princeRupert: [54.32, -130.32], stewart: [55.94, -129.99], vancouver: [49.28, -123.12] };
    const abroad = async (towns: Record<string, number[]>) => {
      const all = await Promise.all(Object.entries(towns).map(async ([k, [lat, lon]]) => ((await knownAbroad({ lat: lat!, lon: lon! })) ? [k] : [])));
      return all.flat();
    };
    expect(await abroad(alaska)).toEqual([]);
    expect(await abroad(canada)).toEqual(Object.keys(canada));
  });
});

describe("allAsked", () => {
  const says = (p: { lat: number; lon: number }, canadaKnown: boolean) => allAsked(neighboursInReach(p, MILES_100), canadaKnown);
  it("lets a list be called empty only when every list in reach was read", () => {
    for (const p of [P.toronto, P.windsor, P.detroit, P.buffalo]) {
      expect(says(p, true)).toBe(true);
      expect(says(p, false)).toBe(false);
    }
    // Nobody reads Mexico's.
    for (const p of [P.tijuana, P.juarez, P.matamoros, P.sanDiego]) expect(says(p, true)).toBe(false);
    expect(says(P.norman, false)).toBe(true);
  });
});

describe("before the outline of the states is here", () => {
  it("counts every neighbour that may be in reach, so none goes unasked and no list is called empty", async () => {
    const known = Object.values(P).map((p) => neighboursInReach(p, MILES_100));
    vi.resetModules();
    const fresh = await import("./abroad");
    const early = Object.values(P).map((p) => fresh.neighboursInReach(p, MILES_100));
    known.forEach((k, i) => {
      if (k.canada) expect(early[i]!.canada).toBe(true);
      if (k.others) expect(early[i]!.others).toBe(true);
    });
  });
  it("never decides on a guess whether the weather service warns there", async () => {
    vi.resetModules();
    const fresh = await import("./abroad");
    expect(await Promise.all([P.windsor, P.detroit, P.juarez, P.elPaso, P.buffalo].map(fresh.knownAbroad))).toEqual([true, false, true, false, false]);
  });
});
