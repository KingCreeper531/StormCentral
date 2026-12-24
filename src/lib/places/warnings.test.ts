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
/** With beds, and the rural ones that only have an emergency room. */
let hospitals: StormPlace[] = [];
let emergency: StormPlace[] = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readFileSync(path.join(PUBLIC, url)))));
  for (const file of readdirSync(path.join(PUBLIC, "places"))) {
    const [lat, lon] = file.split(".")[0]!.split("_").map(Number) as [number, number];
    const square = await decodeSquare(gunzipSync(readFileSync(path.join(PUBLIC, "places", file))), lat, lon);
    everything.push(...square!.places);
  }
  hospitals = everything.filter((p) => p.kind === "hospital");
  emergency = everything.filter((p) => p.kind === "emergencyHospital");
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
    const found = [...answer!.places, ...hospitalsIn(area), ...emergency.filter((p) => geometryContains(area, p))];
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

describe("hospitals side by side", () => {
  const near = (lat: number, lon: number, km: number) => hospitals.filter((p) => haversineKm(p, { lat, lon }) < km).map((p) => p.name).sort();

  // Neither the cancer centers (MD Anderson, Dana-Farber, Sloan Kettering) nor other hospitals of one specialty.
  it.each<[string, number, number, number, string[]]>([
    ["the Texas Medical Center in Houston", 29.7105, -95.3985, 0.9, ["Baylor St Lukes Medical Center", "Ben Taub Hospital", "Houston Methodist Hospital", "Memorial Hermann - Texas Medical Center", "Texas Children's Hospital"]],
    ["Oklahoma City", 35.4815, -97.4985, 1, ["OU Health Oklahoma Children's Hospital", "OU Medical Center", "Oklahoma City VA Medical Center"]],
    ["First Avenue in Manhattan", 40.7395, -73.9755, 0.6, ["Bellevue Hospital Center", "NYU Langone Hospitals", "VA New York Harbor Healthcare System - NY Div."]],
    ["the Upper East Side of Manhattan", 40.769, -73.958, 0.8, ["Lenox Hill Hospital", "New York-Presbyterian Hospital"]],
    ["Longwood in Boston", 42.3375, -71.106, 0.6, ["Beth Israel Deaconess Medical Center", "Boston Children's Hospital", "Brigham and Women's Hospital"]],
    ["the Illinois Medical District in Chicago", 41.872, -87.673, 0.7, ["Jesse Brown VA Medical Center - VA Chicago Healthcare System", "John H Stroger Jr Hospital", "Rush University Medical Center", "University of Illinois Hospital and Clinics"]],
    // Rainbow Babies & Children's has the address of the first, and is a part of it.
    ["University Circle in Cleveland", 41.507, -81.612, 1.2, ["Cleveland Clinic", "Louis Stokes Cleveland VA Medical Center", "UH Cleveland Medical Center"]],
  ])("are all there: %s", (_, lat, lon, km, names) => {
    expect(near(lat, lon, km)).toEqual(names);
  });

  it.each([
    ["Children's Hospital of Philadelphia", 39.9485, -75.1938],
    ["Children's Hospital Los Angeles", 34.0976, -118.291],
    ["Children's National Hospital", 38.9273, -77.0144],
    ["Primary Children's Hospital", 40.7713, -111.8388],
    ["Cook Children's Medical Center", 32.7371, -97.3414],
    ["SUNY/Downstate University Hospital of Brooklyn", 40.6548, -73.9442],
    ["UofL Health - Jewish Hospital", 38.2491, -85.7512],
    ["Portland VA Medical Center", 45.4972, -122.684],
    ["Crouse Hospital", 43.0413, -76.1384],
    ["Detroit Receiving Hospital", 42.3535, -83.0551],
    ["Eskenazi Health", 39.7779, -86.184],
  ])("are there: %s", (name, lat, lon) => {
    expect(near(lat, lon, 0.2)).toContain(name);
  });

  // Medicare has one row for all that share a number, so none of these is in its hospital list.
  it.each([
    ["Middle Park Health - Granby", 40.0757, -105.9258],
    ["Lake Region Healthcare", 46.2771, -96.0734],
    ["Penn Highlands Clearfield", 41.0335, -78.4495],
    ["Stony Brook Eastern Long Island Hospital", 41.1104, -72.3613],
    ["Atrium Health Kings Mountain", 35.2417, -81.3562],
    ["UW Health East Madison Hospital", 43.1548, -89.301],
    ["St. Luke's Meridian Medical Center", 43.5995, -116.3523],
    ["Davie Medical Center", 36.0095, -80.4478],
    ["ThedaCare Medical Center - Oshkosh", 44.0134, -88.545],
    ["Interfaith Medical Center", 40.6784, -73.9372],
    ["Mercy Health - St. Charles Hospital", 41.6339, -83.4844],
    ["Willis-Knighton Pierremont", 32.4326, -93.7085],
    ["Lourdes Women's & Children's Hospital", 30.1524, -92.0462],
    ["Our Lady of the Lake Children's Hospital", 30.4004, -91.098],
    ["The Christ Hospital - Liberty Township", 39.3747, -84.3622],
    ["Piedmont Augusta Summerville Campus", 33.4657, -82.0184],
    ["Lahey Medical Center, Peabody", 42.5372, -70.9464],
  ])("are there under another one's number: %s", (name, lat, lon) => {
    expect(near(lat, lon, 0.2)).toContain(name);
  });

  it.each([
    ["Marshfield Medical Center - Ladysmith", 45.4553, -91.116],
    ["Lafayette Hospital and Clinics", 42.6595, -90.1293],
    ["Driscoll Children's Hospital Rio Grande Valley", 26.2539, -98.2027],
    ["Margaret Mary Health Hospital", 39.3152, -85.2074],
    ["Trinity Health Livingston Hospital", 42.568, -83.8028],
    ["Aspirus Chippewa Falls Hospital", 44.9244, -91.3664],
    ["HCA Florida Gainesville Hospital", 29.6155, -82.3877],
  ])("are where they opened or moved to: %s", (name, lat, lon) => {
    expect(near(lat, lon, 0.2)).toContain(name);
  });

  it.each([
    ["California Pacific's old campus in San Francisco", 37.7867, -122.4547],
    ["Froedtert's old hospital in Kenosha", 42.5781, -87.8198],
    ["Dauterive in New Iberia", 30.0069, -91.7945],
    ["Anderson's South Campus in Meridian", 32.3684, -88.699],
    ["Trinity Health's old hospital in Howell", 42.6156, -83.941],
  ])("aren't where none is any more: %s", (_, lat, lon) => {
    expect(near(lat, lon, 0.2)).toEqual([]);
  });

  it("have one sign for the two buildings of Covenant in Saginaw", () => {
    expect(near(43.4284, -83.9565, 0.6)).toEqual(["Covenant Medical Center"]);
  });

  it("are there once, whatever a list says twice", () => {
    for (const [i, one] of hospitals.entries())
      for (const other of [...hospitals.slice(i + 1), ...emergency]) {
        // Far quicker than the distance, for eleven million pairs.
        if (Math.abs(one.lat - other.lat) < 0.003 && Math.abs(one.lon - other.lon) < 0.004) expect(other.name, `${one.name} ${one.lat}, ${one.lon}`).not.toBe(one.name);
      }
  });
});

describe("rural emergency hospitals", () => {
  it.each([
    ["Rolling Fork, Mississippi", "Sharkey Issaquena Community Hospital", 32.9047, -90.8846],
    ["Jordan, Montana", "Garfield County Health Center", 47.3189, -106.9113],
    ["Buffalo, Oklahoma", "Harper County Community Hospital", 36.8447, -99.6284],
  ])("are the only one in %s", (_, name, lat, lon) => {
    expect(emergency.filter((p) => haversineKm(p, { lat, lon }) < 25).map((p) => p.name)).toEqual([name]);
    expect(hospitals.filter((p) => haversineKm(p, { lat, lon }) < 25)).toEqual([]);
  });

  it("are a kind of their own, and the one in Sturgis, Michigan has closed", () => {
    expect(emergency.length).toBeGreaterThan(50);
    expect([...hospitals, ...emergency].filter((p) => haversineKm(p, { lat: 41.7992, lon: -85.4192 }) < 8).map((p) => p.name)).toEqual([]);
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
