import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { exitFeatures, exitSquares, exitsUrl, litRoads, type MilesFile, milesUrl, namedStretches, stateOf, type Stretch, stretchIn, warnedStates } from "./road-miles";

const read = (url: string) => JSON.parse(readFileSync(path.join(process.cwd(), "public", url), "utf8"));
const box = (west: number, south: number, east: number, north: number) => ({ type: "Polygon" as const, coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] });
const stretch = (road: string, from: number, to: number, state: string | null = null): Stretch => ({ road, state, from, to });

it("reads the stretches a warning names, as the offices write them", () => {
  // Norman, Sioux Falls, Shreveport, St. Louis, Charleston, Phoenix and State College, 2024 to 2026.
  expect(namedStretches("This includes Interstate 35 between mile markers\n120 and 135.")).toEqual([stretch("35", 120, 135)]);
  expect(namedStretches("Interstate 29 between mile markers 23 and 48, and between mile markers 59 and 70.")).toEqual([stretch("29", 23, 48), stretch("29", 59, 70)]);
  expect(namedStretches("Interstate 49 near mile marker 33, and between mile markers 35 and 47.")).toEqual([stretch("49", 32.5, 33.5), stretch("49", 35, 47)]);
  expect(namedStretches("This includes Interstate 70 in Missouri between exits 220 and 227.")).toEqual([stretch("70", 220, 227, "MO")]);
  expect(namedStretches("I-95 in South Carolina between Mile Markers 1 and 8.")).toEqual([stretch("95", 1, 8, "SC")]);
  expect(namedStretches("This includes AZ Interstate 40 between mile markers 48 and 60.\nInterstate 70 from mile markers 147 to 169.")).toEqual([stretch("40", 48, 60, "AZ"), stretch("70", 147, 169)]);
  for (const other of ["Business Interstate 40 between mile markers 286 and 289.", "Business\nInterstate 40 near mile marker 146.", "Business I-40 near mile marker 146.", "State Road 60 between Mile Markers 3 and 9.", "Interstate 35 will be impacted.", "US Highway 83 between mile markers 3 and 9.", "Interstate 5 in Baja between mile markers 1 and 2."]) expect(namedStretches(other), other).toEqual([]);
});

it("knows a warning's states by its codes or its areas", () => {
  expect(warnedStates("", "ILC119-163-MOC510-271945-\n/O.NEW.KLSX.TO.W.0036.260427T1901Z-260427T1945Z/")).toEqual(["IL", "MO"]);
  expect(warnedStates("Atoka, OK; Coal, OK; Lamar, TX", "")).toEqual(["OK", "TX"]);
});

it("lights exactly the named stretch: I-35 by Ardmore, miles 24 to 42", () => {
  const ok: MilesFile = read(milesUrl("OK"));
  const lines = stretchIn(ok, stretch("35", 24, 42), box(-97.4, 33.9, -96.9, 34.6))!;
  expect(lines).toHaveLength(1);
  const lats = lines[0]!.map((p) => p[1]!).sort();
  // Exits 24 and 42 on the map.
  expect(lats[0]).toBeCloseTo(34.06, 1);
  expect(lats.at(-1)! - lats[0]!).toBeCloseTo(18 / 69, 1);
});

it("lights nothing where the miles aren't sure or the stretch lies elsewhere", () => {
  const ok: MilesFile = read(milesUrl("OK"));
  expect(stretchIn(ok, stretch("35", 24, 42), box(-97.4, 35.5, -96.9, 36))).toBeNull();
  // One end isn't known: not half of it either.
  const road: MilesFile = { "1": [[[-970000, 10000], [340000, 0], [1000, 600]]] };
  expect(stretchIn(road, stretch("1", 11, 15), box(-98, 33, -95, 35))).toEqual([[[expect.closeTo(-96.833), 34], [expect.closeTo(-96.167), 34]]]);
  expect(stretchIn(road, stretch("1", 11, 19), box(-98, 33, -95, 35))).toBeNull();
  // New York's and Vermont's exits are counted in a row, and Arizona's I-19 is signed in kilometers.
  expect(Object.keys(read(milesUrl("NY")))).not.toEqual(expect.arrayContaining(["87"]));
  expect(Object.keys(read(milesUrl("NY")))).not.toEqual(expect.arrayContaining(["90"]));
  expect(existsSync(path.join(process.cwd(), "public", milesUrl("VT")))).toBe(false);
  expect(Object.keys(read(milesUrl("AZ")))).not.toContain("19");
});

it("takes a stretch's state only from the text, or where the warning is for one state", () => {
  expect(stateOf(stretch("35", 24, 42), ["OK"])).toBe("OK");
  expect(stateOf(stretch("35", 24, 42, "OK"), ["OK", "TX"])).toBe("OK");
  // New Hampshire's miles aren't known: never Maine's instead. Nor Tennessee's for the first miles of Arkansas's I-55.
  expect(stateOf(stretch("95", 2, 7), ["ME", "NH"])).toBeNull();
  expect(stateOf(stretch("55", 1, 4), ["AR", "TN"])).toBeNull();
  // I-29 doesn't run through Kansas, nor I-49 through Oklahoma.
  expect(stateOf(stretch("29", 23, 48), ["KS", "MO"])).toBe("MO");
  expect(stateOf(stretch("49", 41, 93), ["AR", "OK"])).toBe("AR");
  // It has to be a road we know.
  expect(stateOf(stretch("999", 1, 2), ["AR", "OK"])).toBeNull();
  // Without a file, nothing is asked for.
  expect(stateOf(stretch("95", 2, 7, "DE"), ["DE", "PA"])).toBeNull();
  expect(readdirSync(path.join(process.cwd(), "public/names/1/miles")).filter((f) => !stateOf(stretch("1", 1, 2, f.slice(0, 2)), []))).toEqual([]);
});

it("leaves out Interstate 27 in Texas, whose numbers are changing", () => {
  expect(Object.keys(read(milesUrl("TX"))).filter((r) => r.startsWith("27"))).toEqual([]);
  // Between Lubbock and Amarillo.
  const [lubbock, amarillo] = [33.7, 35.05];
  expect(["-105_30", "-105_35"].flatMap((q) => exitFeatures([read(exitsUrl(q))]).features).filter(({ geometry: { coordinates: [lon, lat] } }) => lon! > -101.95 && lon! < -101.6 && lat! > lubbock && lat! < amarillo)).toEqual([]);
});

it("lights the road within the outline where an office counts its miles otherwise than the signs", () => {
  const il: MilesFile = read(milesUrl("IL")), ok: MilesFile = read(milesUrl("OK"));
  const area = (coordinates: [number, number][]) => ({ type: "Polygon" as const, coordinates: [coordinates] });
  const lats = (lines: number[][][]) => lines.flat().map((p) => p[1]!);
  // Davenport, tornado warning of August 21, 2026: by the signs its miles 7 to 11 lie mostly south of the outline.
  const davenport = area([[-89.42, 41.31], [-89.34, 41.44], [-89.16, 41.39], [-89.16, 41.21], [-89.42, 41.31]]);
  const lit = litRoads(il, [stretch("180", 7, 11)], davenport);
  expect(lit).toHaveLength(1);
  expect(Math.min(...lats(lit))).toBeGreaterThan(Math.min(...lats(stretchIn(il, stretch("180", 7, 11), davenport)!)) + 0.03);
  // Tulsa, tornado warning of December 22, 2026.
  const tulsa = area([[-95.77, 36.33], [-95.8, 36.45], [-95.43, 36.59], [-95.3, 36.36], [-95.77, 36.33]]);
  expect(litRoads(ok, [stretch("44", 258, 266)], tulsa)).not.toEqual([stretchIn(ok, stretch("44", 258, 266), tulsa)![0]]);
  expect(litRoads(ok, [stretch("44", 258, 266)], tulsa).length).toBeGreaterThan(0);
});

it("lights nothing instead where the road's part in the outline isn't sure or is much more than named", () => {
  // Ten miles straight west to east, along 34 N.
  const mile = 1 / (69.05 * Math.cos((34 * Math.PI) / 180));
  const road = (from: number, to: number): MilesFile => ({ "1": [[[Math.round((-97 + from * mile) * 1e4), Math.round((to - from) * mile * 1e4)], [340000, 0], [from * 100, (to - from) * 100]]] });
  const around = (from: number, to: number) => box(-97 + from * mile, 33.99, -97 + to * mile, 34.01);
  const lons = (lines: number[][][]) => lines.flat().map((p) => Math.round((p[0]! + 97) / mile));
  // By its numbers, where they fit; else the part within; nothing where the known miles end within; nothing where it's far more.
  expect(lons(litRoads(road(0, 40), [stretch("1", 10, 20)], around(10, 21)))).toEqual([10, 20]);
  expect(lons(litRoads(road(0, 40), [stretch("1", 10, 14)], around(12.4, 17)))).toEqual([12, 17]);
  expect(litRoads(road(0, 15), [stretch("1", 10, 14)], around(12.4, 17))).toEqual([]);
  expect(litRoads(road(0, 40), [stretch("1", 10, 14)], around(12.4, 30))).toEqual([]);
});

it("has a file for every square of exits it asks for, and asks for few", () => {
  const files = readdirSync(path.join(process.cwd(), "public/names/1/exits")).map((f) => f.replace(".json", ""));
  expect(exitSquares([-180, -80, 180, 85])).toEqual([]);
  expect(files.flatMap((f) => { const [x, y] = f.split("_").map(Number) as [number, number]; return exitSquares([x + 1, y + 1, x + 2, y + 2]); }).sort()).toEqual(files.sort());
  expect(exitSquares([-97.6, 34.9, -97.1, 35.1])).toEqual(["-100_30", "-100_35"]);
  const exits = exitFeatures([read(exitsUrl("-100_30"))]).features;
  expect(exits.length).toBeGreaterThan(500);
  for (const { geometry: { coordinates: [lon, lat] }, properties } of exits) expect([lon! >= -100.01 && lon! <= -94.99, lat! >= 29.99 && lat! <= 35.01, /^\d{1,3}([A-H](-[A-H])?)?$/.test(properties!.exit)], JSON.stringify(properties)).toEqual([true, true, true]);
});
