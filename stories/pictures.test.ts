import { describe, expect, it } from "vitest";
import { OWN_PICTURE_NAME, storedPicture } from "../src/lib/feeds/news-pictures";
import type { Briefing } from "./collect";
import { fetchPicture, findPictures, illustrator, mapsFor, outlookDay, outlookPages, type Get, type Told } from "./pictures";
import { boxOf, reaches, statesIn } from "./places";
import type { Studio } from "./studio";
import { winterMap, wpcTime, type Severity } from "./winter-map";

/** Wednesday, Dec 23, 6:25 AM Eastern: the morning run. */
const MORNING = Date.parse("2026-12-23T11:25:00Z");
/** Tuesday evening in the U.S., already Wednesday in UTC. */
const NIGHT = Date.parse("2026-12-23T02:36:00Z");
const story = (over: Partial<Told>): Told => ({ headline: "", dek: "", topic: "severe", region: "the U.S.", importance: 2, paragraphs: [], ...over });
const briefing = (over: Partial<Briefing> = {}): Briefing => ({
  gathered: new Date(MORNING).toISOString(),
  day: "",
  sources: [],
  missing: [],
  outlook: { day1: { risk: "Slight Risk", region: "", summary: "", tornadoPercent: 5, windPercent: 15, hailPercent: 5 }, day2: "Enhanced Risk", day3: "no thunderstorms forecast" },
  ...over,
});

const png = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
const none = () => new Response("", { status: 404 });
/** A web where each address that holds a key gets its answer; the rest answer 404. */
const web = (answers: Record<string, () => Response>) => {
  const asked: string[] = [];
  const get: Get = async (url) => {
    asked.push(url);
    const key = Object.keys(answers).find((k) => url.includes(k));
    return key ? answers[key]!() : none();
  };
  return { get, asked };
};
const studio = (difference = 0.5): Studio => ({
  draw: async () => ({ width: 1200, height: 800, files: { large: new Uint8Array([1]), medium: new Uint8Array([2]), small: new Uint8Array([3]) } }),
  difference: async () => difference,
  close: async () => {},
});
const square = (w: number, s: number) => ({ type: "Polygon" as const, coordinates: [[[w, s], [w + 2, s], [w + 2, s + 2], [w, s + 2], [w, s]]] });
const shapes = (...features: { at: [number, number]; properties: object }[]) => () => Response.json({ features: features.map((f) => ({ type: "Feature", geometry: square(...f.at), properties: f.properties })) });

describe("the day a story is about", () => {
  it("is the weekday it names, counted from the outlooks' own day", () => {
    expect(outlookDay(story({ headline: "Severe storms return to Texas Thursday" }), MORNING)).toBe(2);
    expect(outlookDay(story({ headline: "Severe storms return to Texas Wednesday" }), MORNING)).toBe(1);
    // The same UTC day, but Tuesday's outlook still runs.
    expect(outlookDay(story({ headline: "Severe storms return to Texas Wednesday" }), NIGHT)).toBe(2);
    expect(outlookDay(story({ headline: "Severe storms on Monday" }), MORNING)).toBeNull();
  });
  it("is today when it says so, names no day, or only says until when", () => {
    for (const headline of ["Tornado watches tonight", "Heavy snow in Iowa through Thursday", "Severe storms in Texas"]) expect(outlookDay(story({ headline }), MORNING), headline).toBe(1);
    expect(outlookDay(story({ headline: "Severe storms in Texas", dek: "A Slight Risk is out for Thursday." }), MORNING)).toBe(2);
  });
});

describe("the outlook's address", () => {
  it("is the newest out by then, then the ones before it", () => {
    const pages = (day: number, now: number) => outlookPages(day, now).map((p) => p.split("/").at(-1));
    expect(pages(1, MORNING)).toEqual(["day1otlk_20261223_1200", "day1otlk_20261223_0100", "day1otlk_20261222_2000", "day1otlk_20261222_1630"]);
    expect(pages(1, NIGHT)[0]).toBe("day1otlk_20261223_0100");
    expect(pages(2, MORNING).slice(0, 3)).toEqual(["day2otlk_20261223_0700", "day2otlk_20261223_0600", "day2otlk_20261222_1730"]);
    expect(outlookPages(3, MORNING)[0]).toBe("https://www.spc.noaa.gov/products/outlook/archive/2026/day3otlk_20261223_0830");
  });
});

describe("where a story is about", () => {
  it("reads states and regions", () => {
    expect(statesIn("Heavy snow from Iowa to West Virginia").sort()).toEqual(["IA", "WV"]);
    expect(statesIn("the southern Plains").sort()).toEqual(["OK", "TX"]);
    expect(statesIn("the Tennessee Valley").sort()).toEqual(["AL", "MS", "TN"]);
    expect(statesIn("the U.S.")).toEqual([]);
  });
  it("knows the states' places on the map", () => {
    const [w, s, e, n] = boxOf(["CO"])!;
    expect([w, s, e, n].map(Math.round)).toEqual([-109, 37, -102, 41]);
    expect(boxOf(["AK"])![2]).toBeLessThan(-129);
    expect(boxOf(["XX"])).toBeNull();
    expect(reaches([square(-104, 38)], ["CO"])).toBe(true);
    expect(reaches([square(-80, 28)], ["CO"])).toBe(false);
    expect(reaches([], [])).toBe(false);
  });
});

describe("which map", () => {
  it("fits what the story is about", () => {
    expect(mapsFor(story({ topic: "severe" }))).toEqual(["severe"]);
    expect(mapsFor(story({ topic: "outlook", headline: "Temperatures to swing sharply" }))).toEqual([]);
    expect(mapsFor(story({ topic: "winter", headline: "Heavy snow and winter storm warnings hit Montana" }))).toEqual(["winter", "warnings"]);
    expect(mapsFor(story({ topic: "winter", headline: "Freeze warnings spread across the Southeast" }))).toEqual(["warnings"]);
    expect(mapsFor(story({ topic: "flood", headline: "Moderate flash flood risk for the Southeast" }))).toEqual(["rain"]);
    expect(mapsFor(story({ topic: "flood", headline: "River flooding continues in Florida", dek: "Flood warnings are in effect." }))).toEqual(["warnings"]);
  });
  it("is none for what no map shows: a fire's containment, snow that has fallen", () => {
    expect(mapsFor(story({ topic: "fire", headline: "Aspen Acres Fire is 96% contained" }))).toEqual([]);
    expect(mapsFor(story({ topic: "winter", headline: "Snowfall of up to 14 inches reported in Maine" }))).toEqual([]);
    expect(mapsFor(story({ topic: "other" }))).toEqual([]);
  });
});

describe("finding the pictures", () => {
  const quiet = () => {};

  it("takes the severe storm outlook of the day, stepping back while the newest isn't there yet", async () => {
    const { get, asked } = web({ "day2otlk_20261222_1730_prt.png": png });
    const [found, ...more] = await findPictures(story({ headline: "Severe storms likely in Texas Thursday" }), briefing(), studio(), get, quiet);
    expect(more).toEqual([]);
    expect(found).toMatchObject({ words: "severe", vars: { date: "2026-12-24", risk: "Enhanced (3 of 5)" }, creditUrl: "https://www.spc.noaa.gov/products/outlook/archive/2026/day2otlk_20261222_1730.html" });
    expect(asked).toHaveLength(3);
  });

  it("shows no outlook without a risk on it", async () => {
    const { get, asked } = web({ _prt: png });
    expect(await findPictures(story({ headline: "Storms possible Friday" }), briefing(), studio(), get, quiet)).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("takes the rain outlook that covers the story's day, when its risk is where the story is", async () => {
    const day = (n: number, at: [number, number], outlook: string) => ({ [`wpc_precip_hazards/MapServer/${n}`]: shapes({ at, properties: { outlook, start_time: `2026-12-2${3 + n} 12:00:00`, end_time: `2026-12-2${4 + n} 12:00:00` } }) });
    const { get } = web({ ...day(0, [-87, 33], "Moderate (At Least 40%)"), ...day(1, [-87, 33], "Slight (At Least 15%)"), "plot/220/": png });
    const flood = story({ topic: "flood", headline: "Flash flood risk in Alabama Wednesday" });
    const [found] = await findPictures(flood, briefing(), studio(), get, quiet);
    expect(found).toMatchObject({ words: "rain", vars: { date: "2026-12-23", risk: "Moderate (3 of 4)" } });
    expect(found!.creditUrl).toContain("which:1E");
    expect(await findPictures({ ...flood, headline: "Flash flood risk in Oregon Wednesday" }, briefing(), studio(), get, quiet)).toEqual([]);
  });

  it("draws the winter map only where there is trouble, else shows the warnings", async () => {
    const wssi = (impact: string) => shapes({ at: [-94, 45], properties: { impact, start_time: "12Z 2026/12/23", end_time: "12Z 2026/12/24" } });
    const snow = story({ topic: "winter", headline: "Heavy snow and winter storm warnings in Minnesota" });
    const yes = web({ "wpc_wssi/MapServer/1/": wssi("MODERATE"), "US.png": png });
    const [map] = await findPictures(snow, briefing(), studio(), yes.get, quiet);
    expect(map).toMatchObject({ words: "winter", original: { type: "image/svg+xml" }, vars: { time: "2026-12-23T12:00:00.000Z", end: "2026-12-24T12:00:00.000Z", risk: "Moderate impacts" } });
    const no = web({ "wpc_wssi/MapServer/1/": wssi("WINTER WEATHER AREA"), "US.png": png });
    expect((await findPictures(snow, briefing(), studio(), no.get, quiet)).map((f) => f.words)).toEqual(["warnings"]);
  });

  it("adds the radar to an important story about now, when there is something on it", async () => {
    const { get, asked } = web({ _prt: png, "radmap.php": png });
    const big = story({ headline: "Tornado watches in Texas and Oklahoma tonight", importance: 4 });
    expect((await findPictures(big, briefing(), studio(0.1), get, quiet)).map((f) => f.words)).toEqual(["severe", "radar"]);
    expect(asked.find((u) => u.includes("radmap"))).toContain("ts=202612231120");
    expect((await findPictures(big, briefing(), studio(0.001), get, quiet)).map((f) => f.words)).toEqual(["severe"]);
    expect((await findPictures({ ...big, headline: "Tornadoes possible in Texas Thursday" }, briefing(), studio(), get, quiet)).map((f) => f.words)).toEqual(["severe"]);
    expect((await findPictures({ ...big, importance: 2 }, briefing(), studio(), get, quiet)).map((f) => f.words)).toEqual(["severe"]);
  });

  it("shows a named storm's cone, or where one could form, never an empty map", async () => {
    const storms = { activeStorms: [{ id: "al092026", name: "Ida", classification: "HU", binNumber: "AT4", intensity: "95", pressure: "960", latitudeNumeric: 26, longitudeNumeric: -88, movementDir: 320, movementSpeed: 12, lastUpdate: "2026-12-23T09:00:00.000Z", publicAdvisory: { advNum: "015A", issuance: "2026-12-23T09:00:00.000Z" } }] };
    const cone = web({ "CurrentStorms.json": () => Response.json(storms), AL092026_5day_cone_15: png });
    const [found] = await findPictures(story({ topic: "tropical", headline: "Hurricane Ida nears Louisiana" }), briefing(), studio(), cone.get, quiet);
    expect(found).toMatchObject({ words: "cone", vars: { storm: "Hurricane Ida" }, creditUrl: "https://www.nhc.noaa.gov/archive/2026/graphics/AL092026/AL092026_5day_cone_15.png" });

    const tropics = story({ topic: "tropical", headline: "New system may form in the Atlantic" });
    const outlook = (text: string) => web({ "CurrentStorms.json": () => Response.json({ activeStorms: [] }), "TWOAT.xml": () => new Response(text), xgtwo_atl_7d0: png });
    expect((await findPictures(tropics, briefing(), studio(), outlook("Formation chance through 7 days...medium...50 percent.").get, quiet))[0]).toMatchObject({ words: "tropics", vars: { time: "2026-12-23T06:00:00.000Z" } });
    expect(await findPictures(tropics, briefing(), studio(), outlook("Tropical cyclone formation is not expected during the next <br />7 days.").get, quiet)).toEqual([]);
  });

  it("a server that fails costs a picture, never the story", async () => {
    const said: string[] = [];
    const broken: Get = async () => {
      throw new Error("down");
    };
    const bad = story({ headline: "Tornado watches in Texas tonight", importance: 5 });
    expect(await findPictures(bad, briefing(), studio(), broken, (l) => said.push(l))).toEqual([]);
    expect(said).toHaveLength(2);
    const { get } = web({ _prt: png });
    const cannotDraw: Studio = { ...studio(), draw: async () => Promise.reject(new Error("too big")) };
    expect(await illustrator(briefing(), cannotDraw, get, () => {}, quiet)(bad)).toEqual(bad);
  });
});

describe("keeping them", () => {
  it("saves three sizes under a name the app takes, once for two stories", async () => {
    const { get } = web({ _prt: png });
    const saved: string[] = [];
    const illustrate = illustrator(briefing(), studio(), get, (name) => saved.push(name), () => {});
    const [a, b] = [await illustrate(story({ headline: "Storms in Texas" })), await illustrate(story({ headline: "Storms in Ohio" }))];
    expect(saved).toHaveLength(3);
    for (const name of saved) expect(name).toMatch(OWN_PICTURE_NAME);
    expect(b.pictures).toEqual(a.pictures);
    expect(storedPicture(JSON.parse(JSON.stringify(a.pictures![0])))).toMatchObject({ width: 1200, height: 800, credit: "NOAA/NWS Storm Prediction Center" });
  });

  it("takes only pictures, and not enormous ones", async () => {
    await expect(fetchPicture(async () => new Response("<html>", { headers: { "content-type": "text/html" } }), "https://a.example/x.png")).rejects.toThrow("no picture");
    await expect(fetchPicture(async () => new Response(new Uint8Array(9_000_000), { headers: { "content-type": "image/png" } }), "https://a.example/x.png")).rejects.toThrow("bytes");
    await expect(fetchPicture(async () => new Response("", { status: 500 }), "https://a.example/x.png")).rejects.toThrow("500");
  });
});

describe("our winter map", () => {
  it("says what it shows, when, who drew it and whose forecast it is", () => {
    const areas = [{ type: "Feature", geometry: square(-94, 45), properties: { impact: "MODERATE" } }] as Severity[];
    const svg = winterMap(areas, Date.parse("2026-12-23T12:00:00Z"), Date.parse("2026-12-24T12:00:00Z"));
    expect(svg).toContain("Moderate impacts");
    expect(svg).not.toContain("Extreme impacts");
    expect(svg).toMatch(/Wed, Dec 23, 7\sAM to Thu, Dec 24, 7\sAM, Eastern time/);
    expect(svg).toContain("Map: Storm Central. Data: NOAA/NWS Weather Prediction Center.");
    expect(svg).not.toContain("NaN");
  });
  it("reads WPC's times", () => {
    expect(wpcTime("06Z 2026/12/23")).toBe(Date.parse("2026-12-23T06:00:00Z"));
    expect(wpcTime("soon")).toBeNull();
  });
});
