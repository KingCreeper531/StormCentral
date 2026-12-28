import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aviationMetarsFeed, aviationNowFeed } from "./aviation";
import { readNames, readReports } from "./every-airport";
import { setUpstreamTransport } from "./upstream";

/* Shapes of aviationweather.gov's cache files, from the ones of December 28, 2026, 12:37 UTC. */
const HEAD = "raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees";
const time = new Date(Date.now() - 20 * 60_000).toISOString();
const row = (id: string, lat: number, lon: number, says = "10SM CLR 07/06 A2991 RMK AO2") => `"METAR ${id} 281153Z AUTO 01023G32KT ${says}",${id},${time},${lat.toFixed(4)},${lon.toFixed(4)},2,1,10,23,32`;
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

  it("tells the report without its town where the names can't be had", async () => {
    vi.setSystemTime(Date.now() + 40 * 24 * 60 * 60_000);
    const later = new Date(Date.now() - 20 * 60_000).toISOString();
    answers(packed(CSV.replaceAll(time, later)), () => new Response(null, { status: 403 }));
    const pocono = await aviationNowFeed.load(new URLSearchParams("lat=41.122&lon=-75.365"));
    expect(pocono.airports[0]).toMatchObject({ id: "KMPO", town: null, falls: "-SN" });
  });

  it("doesn't take a file cut off for a quiet hour", () => {
    expect(() => readReports([HEAD, ...AIRPORTS].join("\n"))).toThrow("Only 5 airports");
  });

  it("reads quotes in a report, and names as the API writes them", () => {
    const [first] = readReports([HEAD, `"METAR KAAA 281153Z AUTO RMK ""A"" AO2",KAAA,${time},40.0,-90.0,`, ...REST].join("\n"));
    expect(first).toMatchObject({ icaoId: "KAAA", rawOb: 'METAR KAAA 281153Z AUTO RMK "A" AO2', lat: "40.0" });
    const names = readNames(NAMES);
    expect([names.get("KMPO"), names.get("EGLL")]).toEqual(["Mount Pocono Muni, PA, US", "London/Heathrow Intl, GB"]);
  });
});
