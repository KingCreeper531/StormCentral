import { beforeAll, describe, expect, it, vi } from "vitest";
import { allAsked, neighboursInReach } from "./abroad";
import { nearAlerts } from "./near-alerts";
import { knownAbroad, nobodyWarns, usListTells } from "./abroad-words";
import { outsideUs } from "./outside-us";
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

describe("usListTells", () => {
  const KM = 250;
  const says = (p: { lat: number; lon: number }, covered: boolean | undefined) => usListTells(p, KM, covered);
  it("tells that there's nothing only where all around is in the US", () => {
    for (const k of ["norman", "newOrleans", "losAngeles", "newYork", "tampa", "honolulu"] as const) expect([k, says(P[k], true)]).toEqual([k, k === "losAngeles" ? "us" : "all"]);
    const seattle = { lat: 47.61, lon: -122.33 };
    for (const p of [seattle, P.detroit, P.buffalo, P.sanDiego, P.elPaso, P.miami]) expect(says(p, true)).toBe("us");
  });
  it("speaks of the US part from the other side of the border, and of nothing further away", () => {
    for (const k of ["toronto", "windsor", "vancouver", "tijuana", "juarez", "matamoros"] as const) expect([k, says(P[k], false)]).toEqual([k, "us"]);
    const far = { moncton: { lat: 48.5, lon: -64.5 }, cancun: { lat: 21.16, lon: -86.85 }, mexico: { lat: 19.43, lon: -99.13 }, edmonton: { lat: 55, lon: -113.49 }, iqaluit: { lat: 63.75, lon: -68.52 }, london: { lat: 51.5, lon: -0.1 } };
    for (const [k, p] of Object.entries(far)) expect([k, says(p, false)]).toEqual([k, null]);
  });
  it("knows the 48 states before the NWS has answered, and is careful elsewhere", () => {
    expect(says(P.norman, undefined)).toBe("all");
    expect(says(P.detroit, undefined)).toBe("us");
    expect(says({ lat: 51.5, lon: -0.1 }, undefined)).toBeNull();
  });
});

it("nobodyWarns: neither for a place the US or Canada warns for, nor while that isn't sure", () => {
  const far = { cancun: { lat: 21.16, lon: -86.85 }, mexico: { lat: 19.43, lon: -99.13 }, nassau: { lat: 25.05, lon: -77.35 }, london: { lat: 51.5, lon: -0.1 }, tokyo: { lat: 35.7, lon: 139.7 }, apia: { lat: -13.83, lon: -171.77 } };
  for (const [k, p] of Object.entries({ ...far, tijuana: P.tijuana, juarez: P.juarez })) expect([k, nobodyWarns(p)]).toEqual([k, true]);
  const theirs = { ...P, anchorage: { lat: 61.2, lon: -149.9 }, juneau: { lat: 58.3, lon: -134.4 }, adak: { lat: 51.88, lon: -176.65 }, sanJuan: { lat: 18.45, lon: -66.1 }, pagoPago: { lat: -14.28, lon: -170.7 }, swains: { lat: -11.05, lon: -171.08 }, iqaluit: { lat: 63.75, lon: -68.52 }, offshore: { lat: 32, lon: -78 } };
  for (const [k, p] of Object.entries(theirs)) if (!["tijuana", "juarez", "matamoros"].includes(k)) expect([k, nobodyWarns(p)]).toEqual([k, false]);
});

it("outsideUs: Canada and everywhere else, but nowhere the NWS warns, nor while that isn't sure", () => {
  const abroad = { windsor: [42.3, -83.02], toronto: [43.65, -79.38], whitehorse: [60.72, -135.05], vancouver: [49.28, -123.12], berlin: [52.52, 13.4], nassau: [25.05, -77.35], mexico: [19.43, -99.13], bimini: [25.73, -79.3], tortola: [18.42, -64.62], victoria: [48.42, -123.37], grandManan: [44.7, -66.81], beaverCreek: [62.38, -140.87] };
  const ours = { detroit: [42.33, -83.05], norman: [35.22, -97.44], juneau: [58.3, -134.42], anchorage: [61.2, -149.9], honolulu: [21.3, -157.86], sanJuan: [18.4, -66.1], guam: [13.47, 144.75],
    monhegan: [43.7645, -69.315], rockHarbor: [48.145, -88.482], blockIsland: [41.17, -71.58], nantucket: [41.28, -70.1], keyWest: [24.555, -81.78], dryTortugas: [24.63, -82.87], avalon: [33.34, -118.33], beaverIsland: [45.75, -85.52], dutchHarbor: [53.89, -166.54], adak: [51.88, -176.65], attu: [52.9, 172.9], saintCroix: [17.73, -64.73], eastEnd: [18.339, -64.674],
    islesOfShoals: [42.98, -70.61], farallones: [37.7, -123], smithIsland: [48.319, -122.842], eagleAlaska: [64.79, -141.2], memphremagog: [45.0044, -72.2221], northOfPleasantPoint: [44.9782, -67.0521] };
  for (const [k, [lat, lon]] of Object.entries(abroad)) expect([k, outsideUs({ lat: lat!, lon: lon! })]).toEqual([k, true]);
  for (const [k, [lat, lon]] of Object.entries(ours)) expect([k, outsideUs({ lat: lat!, lon: lon! })]).toEqual([k, false]);
});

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
  it("knows the United States' part of the Great Lakes from Canada's, and both from the towns on Canada's shores", async () => {
    const us = { michigan: [42.16, -87.03], huron: [44.42, -82.7], superior: [47.6, -87.5], whitefishBay: [46.6, -84.8], stClair: [42.42, -82.84], erie: [42.1, -81.4], ontario: [43.6, -77.7], lubecSouth: [44.84, -66.98], quoddyHead: [44.815, -66.951] };
    const canada = { superiorNorth: [48.3, -87], huronEast: [44.4, -82], stClairEast: [42.426, -82.7], erieNorth: [42.5, -81], ontarioNorth: [43.75, -78],
      sarnia: [42.97, -82.4], goderich: [43.74, -81.71], windsor: [42.31, -83.04], amherstburg: [42.1, -83.11], leamington: [42.05, -82.6], peleeIsland: [41.77, -82.65], walpoleIsland: [42.6, -82.5], portColborne: [42.89, -79.25], fortErie: [42.9, -78.93],
      niagaraOnTheLake: [43.255, -79.07], toronto: [43.65, -79.38], kingston: [44.23, -76.48], wolfeIsland: [44.18, -76.35], saultSteMarie: [46.52, -84.33], stJosephIsland: [46.2, -83.95], thunderBay: [48.38, -89.25], campobello: [44.885, -66.955] };
    const abroad = async (spots: Record<string, number[]>) => (await Promise.all(Object.entries(spots).map(async ([k, [lat, lon]]) => ((await knownAbroad({ lat: lat!, lon: lon! })) ? [k] : [])))).flat();
    expect(await abroad(us)).toEqual([]);
    expect(await abroad(canada)).toEqual(Object.keys(canada));
  });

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
    const fresh = await import("./abroad-words");
    expect(await Promise.all([P.windsor, P.detroit, P.juarez, P.elPaso, P.buffalo].map(fresh.knownAbroad))).toEqual([true, false, true, false, false]);
  });
});
