import { describe, expect, it } from "vitest";
import { OWN_PICTURE_NAME, storedPicture } from "../src/lib/feeds/news-pictures";
import type { Briefing } from "./collect";
import { fetchPicture, findPictures, illustrator, mapsFor, outlookPages, storyDays, type Get, type Told } from "./pictures";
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
/** Places to put a risk, as the southwest corner of a square. */
const TEXAS: [number, number] = [-100, 31];
const ALABAMA: [number, number] = [-87.5, 32];
const GEORGIA: [number, number] = [-84, 32];
const IOWA: [number, number] = [-94, 41];
/** An outlook of the Storm Prediction Center: its map, and the same outlook as shapes. */
const spc = (page: string, ...areas: [label: string, at: [number, number]][]) => ({ [`${page}_prt.png`]: png, [`${page}_cat.lyr.geojson`]: shapes(...areas.map(([LABEL, at]) => ({ at, properties: { LABEL } }))) });
/** One day of the Weather Prediction Center's flash flood outlook, from `start` to `end` in UTC. */
const wpc = (layer: number, start: string, end: string, ...areas: [outlook: string, at: [number, number]][]) => ({
  [`wpc_precip_hazards/MapServer/${layer}/`]: shapes(...areas.map(([outlook, at]) => ({ at, properties: { outlook, start_time: start, end_time: end } }))),
});

describe("the day a story is about", () => {
  const days = (over: Partial<Told>, now = MORNING) => storyDays(story(over), now);
  it("is the weekday it names, counted from the outlooks' own day", () => {
    expect(days({ headline: "Severe storms return to Texas Thursday" })).toEqual([2]);
    expect(days({ headline: "Severe storms return to Texas Wednesday" })).toEqual([1]);
    // The same UTC day, but Tuesday's outlook still runs.
    expect(days({ headline: "Severe storms return to Texas Wednesday" }, NIGHT)).toEqual([2]);
    expect(days({ headline: "Severe storms return to Texas from Wednesday to Friday" }, NIGHT)).toEqual([2]);
    expect(days({ headline: "Severe storms Thursday", dek: "Snow follows on Friday." })).toEqual([2, 3]);
  });
  it("is today when it says so, names no day, or only says until when", () => {
    for (const headline of ["Tornado watches tonight", "Heavy snow in Iowa through Thursday", "Severe storms in Texas"]) expect(days({ headline }), headline).toEqual([1]);
  });
  it("is read from the first line, then the first paragraphs, when the headline doesn't say", () => {
    expect(days({ headline: "Severe storms in Texas", dek: "A Slight Risk is out for Thursday." })).toEqual([2]);
    expect(days({ headline: "Severe storms in Texas", paragraphs: ["Storms are likely on Thursday.", "They reach Louisiana on Friday."] })).toEqual([2, 3]);
    expect(days({ headline: "Severe storms in Texas", paragraphs: ["Storms are likely.", "Hail is possible.", "Friday looks quiet."] })).toEqual([1]);
  });
  it("understands tomorrow", () => {
    expect(days({ headline: "Severe storms expected in Florida tomorrow" })).toEqual([2]);
    expect(days({ headline: "Severe storms expected in Florida tomorrow" }, NIGHT)).toEqual([2]);
  });
  it("is none for a day that is over or too far off", () => {
    for (const headline of ["Severe storms on Monday", "Tornadoes hit Alabama Tuesday", "Storms tore through Alabama yesterday"]) expect(days({ headline }), headline).toEqual([]);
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
    // Inside a box around Texas, but in Oklahoma; around all of Iowa; in the hole of a ring around Iowa.
    expect(reaches([square(-98.5, 34.5)], ["TX"])).toBe(false);
    expect(reaches([square(-98.5, 34.5)], ["OK"])).toBe(true);
    const around = (d: number) => [[-97 - d, 40 - d], [-90 + d, 40 - d], [-90 + d, 44 + d], [-97 - d, 44 + d], [-97 - d, 40 - d]];
    expect(reaches([{ type: "Polygon", coordinates: [around(3)] }], ["IA"])).toBe(true);
    expect(reaches([{ type: "Polygon", coordinates: [around(3), around(1)] }], ["IA"])).toBe(false);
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
  it("isn't taken away by a report in a story about what comes next", () => {
    expect(mapsFor(story({ topic: "winter", headline: "Winter storm brings heavy snow to the West", dek: "Stevens Pass reported 23 inches, and forecasters warned of 1-3 feet." }))).toEqual(["winter"]);
    expect(mapsFor(story({ topic: "severe", headline: "Tornado watches in Texas tonight", dek: "Hail was reported near Abilene." }))).toEqual(["severe"]);
    expect(mapsFor(story({ topic: "severe", headline: "Cleanup starts in Alabama as more severe storms are expected" }))).toEqual(["severe"]);
  });
  it("is none for what no map shows: a fire's containment, storms and snow that are over", () => {
    expect(mapsFor(story({ topic: "fire", headline: "Aspen Acres Fire is 96% contained" }))).toEqual([]);
    expect(mapsFor(story({ topic: "winter", headline: "Snowfall of up to 14 inches reported in Maine" }))).toEqual([]);
    expect(mapsFor(story({ topic: "winter", headline: "Snow piles up in Washington and Oregon mountains", dek: "Mount Saint Helens, Washington, reported 29 inches, the largest snow total in the latest reports." }))).toEqual([]);
    expect(mapsFor(story({ topic: "winter", headline: "Heavy snow hits Montana", dek: "Stevens Pass reported 23 inches." }))).toEqual(["winter"]);
    expect(mapsFor(story({ topic: "severe", headline: "Tornadoes damage homes in Alabama and Georgia" }))).toEqual([]);
    expect(mapsFor(story({ topic: "flood", headline: "Flash flooding kills two in Georgia" }))).toEqual([]);
    expect(mapsFor(story({ topic: "other" }))).toEqual([]);
  });
});

describe("finding the pictures", () => {
  const quiet = () => {};

  it("takes the severe storm outlook of the day, stepping back while the newest isn't there yet", async () => {
    const { get } = web(spc("day2otlk_20261222_1730", ["TSTM", IOWA], ["SLGT", TEXAS], ["ENH", TEXAS]));
    const [found, ...more] = await findPictures(story({ headline: "Severe storms likely in Texas Thursday" }), briefing(), studio(), get, quiet);
    expect(more).toEqual([]);
    expect(found).toMatchObject({ words: "severe", vars: { date: "2026-12-24", risk: "Enhanced (3 of 5)" }, creditUrl: "https://www.spc.noaa.gov/products/outlook/archive/2026/day2otlk_20261222_1730.html" });
  });

  it("shows no severe storm outlook without a risk where the story is", async () => {
    const texas = story({ headline: "Severe storms possible in Texas Thursday" });
    const page = "day2otlk_20261223_0700";
    expect(await findPictures(texas, briefing(), studio(), web(spc(page, ["TSTM", TEXAS])).get, quiet)).toEqual([]);
    expect(await findPictures(texas, briefing(), studio(), web(spc(page, ["TSTM", TEXAS], ["SLGT", IOWA])).get, quiet)).toEqual([]);
    expect(await findPictures(texas, briefing(), studio(), web(spc(page, ["MRGL", TEXAS], ["SLGT", IOWA])).get, quiet)).toHaveLength(1);
    // Without the shapes nobody can say where the risk is.
    expect(await findPictures(texas, briefing(), studio(), web({ [`${page}_prt.png`]: png }).get, quiet)).toEqual([]);
  });

  it("gives storms that are over no forecast of what comes next, and no radar of now", async () => {
    const { get, asked } = web({ ...spc("day1otlk_20261223_1630", ["SLGT", ALABAMA]), "radmap.php": png });
    const at = briefing({ gathered: "2026-12-23T17:00:00Z" });
    expect(await findPictures(story({ headline: "Tornadoes damage homes in Alabama and Georgia", importance: 4 }), at, studio(), get, quiet)).toEqual([]);
    expect(await findPictures(story({ headline: "Severe storms hit Alabama Tuesday", importance: 4 }), at, studio(), get, quiet)).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("takes the rain outlook that covers the story's day, when its risk is where the story is", async () => {
    const { get } = web({ ...wpc(0, "2026-12-23 12:00:00", "2026-12-24 12:00:00", ["Moderate (At Least 40%)", ALABAMA]), ...wpc(1, "2026-12-24 12:00:00", "2026-12-25 12:00:00", ["Slight (At Least 15%)", ALABAMA]), "plot/220/": png });
    const flood = story({ topic: "flood", headline: "Flash flood risk in Alabama Wednesday" });
    const [found] = await findPictures(flood, briefing(), studio(), get, quiet);
    expect(found).toMatchObject({ words: "rain", vars: { date: "2026-12-23", risk: "Moderate (3 of 4)" } });
    expect(found!.creditUrl).toContain("which:1E");
    expect(await findPictures({ ...flood, headline: "Flash flood risk in Oregon Wednesday" }, briefing(), studio(), get, quiet)).toEqual([]);
  });

  describe("an evening story about the next day", () => {
    // The outlooks as they stood that evening: Tuesday's has a few hours left.
    const outlooks = web({
      ...wpc(0, "2026-12-23 01:00:00", "2026-12-23 12:00:00", ["Slight (At Least 15%)", ALABAMA]),
      ...wpc(1, "2026-12-23 12:00:00", "2026-12-24 12:00:00", ["Slight (At Least 15%)", ALABAMA], ["Moderate (At Least 40%)", GEORGIA]),
      ...wpc(2, "2026-12-24 12:00:00", "2026-12-25 12:00:00", ["Marginal (At Least 5%)", GEORGIA]),
      "plot/220/": png,
    });
    const evening = briefing({ gathered: new Date(NIGHT).toISOString() });
    // As it was published on December 23, 02:36 UTC.
    const real = story({
      topic: "flood",
      region: "the Southeast",
      headline: "Flash flooding possible across the Southeast as heavy rain spreads northeast",
      dek: "The Weather Prediction Center has placed parts of the Florida Panhandle, Alabama and Georgia at Moderate Risk, with 2 to 4 inches of rain likely.",
      paragraphs: ["The Weather Prediction Center has placed portions of the Florida Panhandle, southern Alabama and Georgia under a Moderate Risk, level 3 of 4, for flash flooding on Wednesday.", "A Slight Risk of severe storms is out too."],
    });
    const find = (told: Told) => findPictures(told, evening, studio(), outlooks.get, quiet);

    it("gets that day's map, by the weekday in its text", async () => {
      const [found] = await find(real);
      expect(found).toMatchObject({ words: "rain", vars: { date: "2026-12-23", risk: "Moderate (3 of 4)" } });
      expect(found!.creditUrl).toContain("which:2E");
    });

    it("gets the day that has the risk it names, when it names no day at all", async () => {
      expect((await find({ ...real, paragraphs: [] }))[0]!.vars).toEqual({ date: "2026-12-23", risk: "Moderate (3 of 4)" });
    });

    it("gets no map when none has that risk where the story is", async () => {
      expect(await find({ ...real, dek: "Parts of Alabama are at High Risk.", paragraphs: [] })).toEqual([]);
      expect(await find({ ...real, headline: "Moderate Risk of flash floods in Alabama on Thursday", dek: "", region: "Alabama", paragraphs: [] })).toEqual([]);
      expect(await find({ ...real, headline: "Moderate Risk of flash floods in Alabama", dek: "", region: "Alabama", paragraphs: [] })).toEqual([]);
    });

    it("gets no radar of tonight", async () => {
      const { get } = web({ ...spc("day2otlk_20261222_1730", ["ENH", ALABAMA]), ...spc("day1otlk_20261223_0100", ["SLGT", ALABAMA]), "radmap.php": png });
      const severe = story({ headline: "Severe storms threaten Alabama", dek: "An Enhanced Risk is out.", importance: 4 });
      const found = await findPictures(severe, evening, studio(), get, quiet);
      expect(found.map((f) => [f.words, f.vars.date])).toEqual([["severe", "2026-12-23"]]);
    });
  });

  it("takes the winter map that covers the story's day", async () => {
    const wssi = (start: string, end: string) => shapes({ at: [-94, 45], properties: { impact: "MODERATE", start_time: start, end_time: end } });
    const { get } = web({ "wpc_wssi/MapServer/1/": wssi("00Z 2026/12/23", "00Z 2026/12/24"), "wpc_wssi/MapServer/2/": wssi("00Z 2026/12/24", "00Z 2026/12/25") });
    const at = briefing({ gathered: new Date(NIGHT).toISOString() });
    const [found] = await findPictures(story({ topic: "winter", headline: "Heavy snow in Minnesota Wednesday" }), at, studio(), get, quiet);
    expect(found!.vars).toMatchObject({ time: "2026-12-23T00:00:00.000Z", end: "2026-12-24T00:00:00.000Z" });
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

  it("leaves out a winter map that is mostly about another storm", async () => {
    const area = (at: [number, number], impact: string) => ({ at, properties: { impact, start_time: "12Z 2026/12/23", end_time: "12Z 2026/12/24" } });
    const storm = (impact: string) => web({ "wpc_wssi/MapServer/1/": shapes(area([-121, 47.5], "MINOR"), area([-94, 45], impact)) });
    const snow = story({ topic: "winter", headline: "Snow expected in Washington", region: "Washington" });
    expect(await findPictures(snow, briefing(), studio(), storm("MAJOR").get, quiet)).toEqual([]);
    expect((await findPictures(snow, briefing(), studio(), storm("MODERATE").get, quiet)).map((f) => f.words)).toEqual(["winter"]);
    expect((await findPictures({ ...snow, headline: "Snow expected in Minnesota", region: "Minnesota" }, briefing(), studio(), storm("MAJOR").get, quiet)).map((f) => f.words)).toEqual(["winter"]);
  });

  it("adds the radar to an important story about now, when there is something on it", async () => {
    const { get, asked } = web({ ...spc("day1otlk_20261223_1200", ["SLGT", TEXAS]), ...spc("day2otlk_20261223_0700", ["SLGT", TEXAS]), "radmap.php": png });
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
    const { get } = web(spc("day1otlk_20261223_1200", ["SLGT", TEXAS]));
    const cannotDraw: Studio = { ...studio(), draw: async () => Promise.reject(new Error("too big")) };
    expect(await illustrator(briefing(), cannotDraw, get, () => {}, quiet)(bad)).toEqual(bad);
  });
});

describe("keeping them", () => {
  it("saves three sizes under a name the app takes, once for two stories", async () => {
    const { get } = web(spc("day1otlk_20261223_1200", ["SLGT", TEXAS], ["SLGT", IOWA]));
    const saved: string[] = [];
    const illustrate = illustrator(briefing(), studio(), get, (name) => saved.push(name), () => {});
    const [a, b] = [await illustrate(story({ headline: "Storms in Texas" })), await illustrate(story({ headline: "Storms in Iowa" }))];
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
