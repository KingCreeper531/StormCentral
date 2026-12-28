import { gzipSync } from "node:zlib";
import { HttpError } from "../api/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aviationMetarsFeed, aviationNowFeed } from "./aviation";
import { readNames, readReports } from "./every-airport";
import { setUpstreamTransport } from "./upstream";

/* Shapes of aviationweather.gov's cache files, from the ones of December 28, 2026, 12:37 UTC. */
const HEAD = "raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees,metar_type,elevation_m";
const time = new Date(Date.now() - 10 * 60_000).toISOString();
const row = (id: string, lat: number, lon: number, says = "10SM CLR 07/06 A2991 RMK AO2", elevM = 32) => `"METAR ${id} 281153Z AUTO 01023G32KT ${says}",${id},${time},${lat.toFixed(4)},${lon.toFixed(4)},2,1,10,METAR,${elevM}`;
const AIRPORTS = [
  row("KMPO", 41.1368, -75.3771, "3SM -SN BR OVC009 02/01 A2988 RMK AO2 PK WND 02036/1054 RAB04E37"),
  row("KAVP", 41.3385, -75.7234),
  row("KNYC", 40.779, -73.9692),
  row("KLGA", 40.7794, -73.8803, "2SM FZRA OVC008 M01/M02 A2990 RMK AO2"),
  row("KEWR", 40.6827, -74.1693),
];
/** Far away, so that the file is as long as a real one. */
const REST = Array.from({ length: 4_000 }, (_, i) => row(`Z${(i + 46_656 / 4).toString(36).toUpperCase().padStart(3, "0")}`, -40 - (i % 40), 100 + (i % 70)));
const CSV = [HEAD, ...AIRPORTS, ...REST].join("\n");
const NAMES = JSON.stringify([
  { icaoId: "KMPO", site: "Mount Pocono Muni", state: "PA", country: "US", priority: 5 },
  { icaoId: "KLGA", site: "New York/La Guardia Arpt", state: "NY", country: "US", priority: 6 },
  { icaoId: "EGLL", site: "London/Heathrow Intl", state: null, country: "GB" },
]);

let asked: string[] = [];
const answers = (reports: () => Response, names: () => Response) =>
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return url.includes("metars.cache") ? reports() : names();
  });
const packed = (text: string) => () => new Response(gzipSync(text));

beforeEach(() => {
  asked = [];
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  setUpstreamTransport(async (url) => {
    asked.push(url);
    return [];
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setUpstreamTransport(async () => ({}));
});

describe("every airport's report from one file", () => {
  it("has the airport next door, which the API leaves out of a big box, and is asked for once by everybody", async () => {
    answers(packed(CSV), packed(NAMES));
    const pocono = await aviationNowFeed.load(new URLSearchParams("lat=41.122&lon=-75.365"));
    expect(pocono.airports.map((a) => [a.id, a.town, a.falls])).toEqual([["KMPO", "Mount Pocono", "-SN"], ["KAVP", null, ""]]);
    expect(pocono.airports[0]!.at).toBe(Date.parse(time));
    const york = await aviationNowFeed.load(new URLSearchParams("lat=40.71&lon=-74.0"));
    expect(york.airports.map((a) => a.id)).toEqual(["KNYC", "KLGA", "KEWR"]);
    expect(york.airports[1]).toMatchObject({ town: "New York", falls: "FZRA" });
    // The map near by: all of them, from the same file.
    const map = await aviationMetarsFeed.load(new URLSearchParams("bbox=-80,40,-70,50"));
    expect(map.airports.map((a) => a[0]).sort()).toEqual(["KAVP", "KEWR", "KLGA", "KMPO", "KNYC"]);
    expect(asked.sort()).toEqual(["https://aviationweather.gov/data/cache/metars.cache.csv.gz", "https://aviationweather.gov/data/cache/stations.cache.json.gz"]);
    // A wide view goes on as the API thins it out.
    await aviationMetarsFeed.load(new URLSearchParams("bbox=-130,20,-60,50"));
    expect(asked.filter((u) => u.includes("bbox="))).toHaveLength(21);
  });

  it("doesn't take a file cut off for a quiet hour", () => {
    expect(() => readReports([HEAD, ...AIRPORTS].join("\n"), undefined, Date.now())).toThrow("Only 5 airports");
  });

  it("takes neither a file that isn't renewed any more nor one with other columns", () => {
    expect(readReports(CSV, undefined, Date.now())).toHaveLength(AIRPORTS.length + REST.length);
    expect(() => readReports(CSV, undefined, Date.now() + 11 * 60_000)).toThrow("isn't renewed");
    // One clock a day ahead doesn't make it new.
    const ahead = row("KZZZ", 40, -90).replace(time, new Date(Date.now() + 24 * 3_600_000).toISOString());
    expect(() => readReports(`${CSV}\n${ahead}`, undefined, Date.now() + 11 * 60_000)).toThrow("isn't renewed");
    expect(() => readReports(CSV.replace("latitude,longitude", "longitude,latitude"), undefined, Date.now())).toThrow("other columns");
  });

  it("reads quotes in a report, and names as the API writes them", () => {
    const [first] = readReports([HEAD, `"METAR KAAA 281153Z AUTO RMK ""A"" AO2",KAAA,${time},40.0,-90.0,METAR,310`, ...REST].join("\n"), undefined, Date.now());
    expect(first).toMatchObject({ icaoId: "KAAA", rawOb: 'METAR KAAA 281153Z AUTO RMK "A" AO2', lat: "40.0", elev: "310" });
    const names = readNames(NAMES);
    expect([names.get("KMPO"), names.get("EGLL")]).toEqual(["Mount Pocono Muni, PA, US", "London/Heathrow Intl, GB"]);
  });

  /** A new day, so that no copy and no failure of the test before is left. */
  const anotherDay = (days: number) => {
    vi.setSystemTime(Date.now() + days * 24 * 3_600_000);
    return CSV.replaceAll(time, new Date(Date.now() - 10 * 60_000).toISOString());
  };
  const place = (i: number) => aviationNowFeed.load(new URLSearchParams(`lat=${(30 + i / 5).toFixed(1)}&lon=-95`));

  it("leaves a file that failed alone for a minute, and asks for twenty places a minute without it: the others have the map's airports", async () => {
    const csv = anotherDay(100);
    answers(() => new Response(null, { status: 503 }), packed(NAMES));
    const got = await Promise.allSettled(Array.from({ length: 90 }, (_, i) => place(i)));
    expect(asked.filter((u) => u.includes("metars.cache"))).toHaveLength(1);
    // Ninety places from 30 to 48° north lie in two tiles.
    expect(asked.filter((u) => u.includes("bbox="))).toHaveLength(22);
    expect(got.filter((r) => r.status === "fulfilled")).toHaveLength(90);
    vi.setSystemTime(Date.now() + 61_000);
    answers(packed(csv), packed(NAMES));
    expect((await aviationNowFeed.load(new URLSearchParams("lat=41.122&lon=-75.365"))).airports[0]).toMatchObject({ id: "KMPO", town: "Mount Pocono", elevM: 32 });
  });

  it("asks nobody again for ten minutes after a refusal", async () => {
    anotherDay(200);
    const no = () => new Response(null, { status: 403 });
    answers(no, no);
    setUpstreamTransport(async (url) => {
      asked.push(url);
      throw new HttpError("Upstream 403 for aviationweather.gov", 403, url);
    });
    for (let i = 0; i < 8; i++) {
      await expect(place(i)).rejects.toBeTruthy();
      vi.setSystemTime(Date.now() + 60_000);
    }
    expect(asked).toHaveLength(3);
  });

  it("asks for no tile of the map either while the API refuses, and for a tile that failed once a minute", async () => {
    anotherDay(250);
    const country = () => aviationMetarsFeed.load(new URLSearchParams("bbox=-130,20,-60,50"));
    let status = 503;
    setUpstreamTransport(async (url) => {
      asked.push(url);
      throw new HttpError(`Upstream ${status} for aviationweather.gov`, status, url);
    });
    for (let i = 0; i < 5; i++) await expect(country()).rejects.toBeTruthy();
    const tiles = new Set(asked);
    expect(tiles.size).toBe(21);
    // Each is tried twice by feeds/upstream, and not again by the next looks.
    expect(asked.length).toBeLessThanOrEqual(42);
    vi.setSystemTime(Date.now() + 61_000);
    status = 403;
    await expect(country()).rejects.toBeTruthy();
    asked = [];
    for (let i = 0; i < 9; i++) {
      vi.setSystemTime(Date.now() + 60_000);
      await expect(country()).rejects.toBeTruthy();
    }
    expect(asked).toEqual([]);
    // A clock set back by an hour doesn't leave it alone for an hour more.
    vi.setSystemTime(Date.now() - 60 * 60_000);
    await expect(country()).rejects.toBeTruthy();
    expect(asked.length).toBeGreaterThan(0);
  });

  it("doesn't wait for names that hang", async () => {
    const csv = anotherDay(300);
    vi.stubGlobal("fetch", (url: string) => (url.includes("metars.cache") ? Promise.resolve(packed(csv)()) : new Promise(() => {})));
    const from = performance.now();
    expect((await aviationNowFeed.load(new URLSearchParams("lat=41.122&lon=-75.365"))).airports[0]).toMatchObject({ id: "KMPO", falls: "-SN" });
    expect(performance.now() - from).toBeLessThan(3_000);
  });

  it("tells the report without its town where the names can't be had", async () => {
    vi.resetModules(); // just started: no names from before (and last, for the tests after it would have two of each module)
    const { aviationNowFeed } = await import("./aviation");
    vi.setSystemTime(Date.now() + 400 * 24 * 60 * 60_000);
    const later = new Date(Date.now() - 10 * 60_000).toISOString();
    answers(packed(CSV.replaceAll(time, later)), () => new Response(null, { status: 403 }));
    const pocono = await aviationNowFeed.load(new URLSearchParams("lat=41.122&lon=-75.365"));
    expect(pocono.airports[0]).toMatchObject({ id: "KMPO", town: null, falls: "-SN" });
  });
});
