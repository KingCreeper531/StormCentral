/**
 * Real warnings against the real files in public/places/. __fixtures__/warnings.json has their shapes; the people in them
 * by cutting every block of the 2020 Census at the line, by area; and how many places of each kind, with a checksum of
 * where they are and their names, which scripts/build-places.py counts straight from its lists.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { crc32, gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { geometryContains, haversineKm, type PolygonalGeometry } from "../geo";
import warnings from "./__fixtures__/warnings.json";
import { decodeSquare, KINDS } from "./format";
import { type Gap, insideArea, type PlaceKind, SHOWN_KINDS, type StormPlace } from "./places";

const PUBLIC = path.join(process.cwd(), "public");
const everything: StormPlace[] = [];
let hospitals: StormPlace[] = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readFileSync(path.join(PUBLIC, url)))));
  for (const file of readdirSync(path.join(PUBLIC, "places"))) {
    const [lat, lon] = file.split(".")[0]!.split("_").map(Number) as [number, number];
    const square = await decodeSquare(gunzipSync(readFileSync(path.join(PUBLIC, "places", file))), lat, lon);
    everything.push(...square!.places);
  }
  hospitals = everything.filter((p) => p.kind === "hospital");
});
afterAll(() => vi.unstubAllGlobals());

const parts = (degrees: number) => Math.round(degrees * 10_000);
/** As in scripts/places/expected.py. */
const summed = (places: StormPlace[]) => {
  const lines = places.map((p) => `${parts(p.lat)} ${parts(p.lon)} ${p.name ?? ""}\n`).sort();
  return [lines.length, crc32(lines.join("")).toString(16).padStart(8, "0")];
};
const hospitalsIn = (shape: PolygonalGeometry) => hospitals.filter((p) => geometryContains(shape, p));

describe.each(warnings)("$name, $why ($warning)", ({ shape, people, places }) => {
  it("has the people of the Census within 5 %, and exactly the places on the lists", async () => {
    const area = shape as PolygonalGeometry;
    const answer = await insideArea(area);
    expect(answer).not.toBeNull();
    expect(Math.abs(answer!.people / people - 1), `${answer!.people} people`).toBeLessThan(0.05);
    const found = [...answer!.places, ...hospitalsIn(area)];
    expect(Object.fromEntries(KINDS.map((kind) => [kind, summed(found.filter((p) => p.kind === kind))]))).toEqual(places);
    expect(answer!.places.every((p) => SHOWN_KINDS.includes(p.kind))).toBe(true);
  });
});

describe("hospitals", () => {
  const near = (lat: number, lon: number, km: number) => hospitals.filter((p) => haversineKm(p, { lat, lon }) < km).map((p) => p.name);

  it("are only those with beds in Moore: neither the emergency room nor what closed in Norman", () => {
    const moore = warnings.find((w) => w.name.startsWith("Moore"))!;
    expect(hospitalsIn(moore.shape as PolygonalGeometry).map((p) => p.name).sort()).toEqual(["INTEGRIS Health Community Hospital - Moore", "Norman Regional"]);
    // The HealthPlex: Medicare calls it just Norman Regional.
    expect(near(35.2596, -97.4895, 0.3)).toEqual(["Norman Regional"]);
    // Norman Regional Moore on Telephone Road.
    expect(near(35.3326, -97.4932, 1)).toEqual([]);
    // Norman Regional Porter, no hospital since July 2024.
    expect(near(35.2301, -97.4392, 0.5)).toEqual([]);
  });

  it.each([
    ["Hahnemann University Hospital, Philadelphia", /hahnemann/i, 39.9575, -75.163],
    ["Crozer-Chester Medical Center, Upland PA", /crozer/i, 39.8565, -75.3676],
    ["Audrain Community Hospital, Mexico MO", /audrain/i, 39.1723, -91.8776],
    ["Callaway Community Hospital, Fulton MO", /callaway/i, 38.8434, -91.9659],
    ["Martin General Hospital, Williamston NC", /martin general/i, 35.8398, -77.0723],
    ["Herington Hospital, Herington KS", /herington/i, 38.6801, -96.9423],
    ["Sacred Heart Hospital, Eau Claire WI", /sacred heart/i, 44.7945, -91.5107],
    ["St. Joseph's Hospital, Chippewa Falls WI", /joseph/i, 44.9506, -91.3598],
  ])("leave out what has closed: %s", (_, name, lat, lon) => {
    expect(near(lat, lon, 0.3)).toEqual([]);
    expect(near(lat, lon, 50).filter((n) => name.test(n ?? ""))).toEqual([]);
  });
});

describe("what no list has", () => {
  const around = (lat: number, lon: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [[[lon - 0.1, lat - 0.1], [lon + 0.1, lat - 0.1], [lon + 0.1, lat + 0.1], [lon - 0.1, lat + 0.1], [lon - 0.1, lat - 0.1]]] });

  it.each<[string, number, number, Gap[]]>([
    ["Lowell near Grand Rapids, Michigan", 42.93, -85.34, ["assistedLiving"]],
    ["Dry Run near Chambersburg, Pennsylvania", 40.17, -77.76, ["assistedLiving"]],
    ["Bayamon, Puerto Rico", 18.39, -66.16, ["assistedLiving", "mobileHomes", "privateSchools"]],
    ["Honolulu", 21.32, -157.85, ["assistedLiving", "mobileHomes"]],
    ["Seattle", 47.6, -122.3, ["assistedLiving"]],
    ["Portland, across the river from Washington", 45.45, -122.65, []],
    ["Toledo, Ohio, just south of Michigan", 41.6, -83.6, []],
    ["Milwaukee", 43.05, -87.95, []],
  ])("is said in %s", async (_, lat, lon, missing) => {
    expect((await insideArea(around(lat, lon)))!.missing).toEqual(missing);
  });
});

describe("the lists", () => {
  const near = (kind: PlaceKind, lat: number, lon: number, km = 0.5) => everything.filter((p) => p.kind === kind && haversineKm(p, { lat, lon }) < km).map((p) => p.name);

  it.each([
    ["Impact | Puget Sound Elementary", 47.4711, -122.2881],
    ["Impact | Salish Sea Elementary", 47.5364, -122.2825],
    ["Impact | Black River Elementary", 47.4501, -122.1841],
    ["Highland Home School", 31.954, -86.314],
    ["Pleasant Home School", 31.158, -86.613],
  ])("have the school %s where it is", (name, lat, lon) => {
    expect(near("school", lat, lon)).toContain(name);
  });

  it("have the parks of Paradise that opened again after the fire of 2018, and none that burned down", () => {
    expect(near("mobileHomes", 39.76, -121.61, 6).sort()).toEqual([
      "Edgewood/Sawmill Estates",
      "Paradise Mobile Estates",
      "Pine Grove Mobile Home Park",
      "Quail Trails Village",
      "Sherwood Forest Mobile Home Park",
    ]);
  });

  it("have no place outside the United States", () => {
    // East of the Virgin Islands there are only Guam, the Marianas and the last of the Aleutians.
    expect(everything.filter((p) => p.lon > -64 && !(p.lon > 144 && p.lon < 147 && p.lat > 13 && p.lat < 21) && !(p.lon > 172 && p.lat > 51))).toEqual([]);
  });
});
