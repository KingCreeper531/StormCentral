import { describe, expect, it } from "vitest";
import { officeStoryItems } from "../src/lib/feeds/news";
import { busiestOffices, KEEP, mergeOffices, officeParagraphs, officeStories, rankStories, type OfficeStory } from "./offices";
import { picturesUsed } from "./publish";
import type { Studio } from "./studio";

const NOW = Date.parse("2026-12-23T07:00:00Z");
const alert = (event: string, office: string, zone = "MNZ060") => ({ properties: { event, parameters: { VTEC: [`/O.NEW.K${office}.XX.W.0001.261223T0730Z-261223T0800Z/`] }, geocode: { UGC: [zone] } } });
const LONG = "Six to nine inches of heavy snow are expected in the Twin Cities tonight, with gusty winds and slow travel through Wednesday evening.";
const raw = (over: object = {}) => ({ title: "Heavy Snow Tonight", description: LONG, altText: "A map of snow amounts.", updateTime: "2026-12-22T21:00:00+00:00", endTime: "2026-12-23T21:00:00+00:00", priority: false, order: 1, download: "https://api.weather.gov/offices/MPX/weatherstories/download/abc", ...over });

describe("the busiest offices", () => {
  it("are the ones with the most serious warnings on land", () => {
    const alerts = [alert("Wind Advisory", "DDC"), alert("Winter Storm Warning", "MPX"), alert("Winter Storm Warning", "MPX"), alert("Tornado Warning", "MOB"), alert("Gale Warning", "OKX"), alert("Flood Watch", "OKX", "ANZ338"), alert("High Surf Advisory", "LOX"), { properties: {} }];
    expect(busiestOffices(alerts)).toEqual(["MOB", "MPX", "DDC"]);
  });
});

describe("an office's story", () => {
  it("is taken when it is fresh and has something to say", () => {
    expect(rankStories([raw({ order: 3 }), raw({ order: 0, title: "Snow Timing" })], NOW).map((s) => s.title)).toEqual(["Snow Timing", "Heavy Snow Tonight"]);
    expect(rankStories([raw({ order: 0 }), raw({ order: 4, priority: true, title: "Blizzard Warning" })], NOW)[0]!.title).toBe("Blizzard Warning");
  });
  it("is left out when it's old, over, bare, advice, about the sea or a poster with photos", () => {
    const bad = [
      { updateTime: "1970-01-01T00:00:00+00:00" }, { updateTime: "2026-12-20T00:00:00+00:00" }, { endTime: "2026-12-23T08:00:00+00:00" }, { title: "Tonight" }, { title: "Weather Story" }, { title: "Daily Decision Support Briefing" },
      { title: "Winter Safety Tips" }, { title: "Coastal Flood Hazards: Know the Difference" }, { title: "Hazardous Marine Conditions" }, { description: "Snow tonight." }, { altText: "A photo of a snowy road." }, { download: "https://evil.example/x.png" }, { title: "" },
    ];
    for (const over of bad) expect(rankStories([raw(over)], NOW), JSON.stringify(over)).toEqual([]);
  });
});

describe("an office's text", () => {
  it("joins lines that were only full, and keeps its paragraphs and lists apart", () => {
    expect(officeParagraphs("Rain showers will start to move into the region tonight along with \nstrong and gusty winds across the mountains.\n\nHeavy rain will follow.")).toEqual(["Rain showers will start to move into the region tonight along with strong and gusty winds across the mountains.", "Heavy rain will follow."]);
    expect(officeParagraphs('♦ 2-4" of rain\n♦Unseasonably mild')).toEqual(['2-4" of rain', "Unseasonably mild"]);
  });
  it("is plain text, without links that lead nowhere", () => {
    expect(officeParagraphs('Good evening!\n\nStay in. <b>Now</b>\nFor more information, visit our social media pages at <a href="https://x.example">X</a>.')).toEqual(["Stay in. Now"]);
  });
});

describe("a run", () => {
  const studio: Studio = { draw: async () => ({ width: 1200, height: 675, files: { large: new Uint8Array(1), medium: new Uint8Array(1), small: new Uint8Array(1) } }), difference: async () => 0, close: async () => {} };
  const fine = async () => null;
  it("makes stories the app takes, and goes on when an office fails", async () => {
    const get = async (url: string) => {
      if (url.includes("/alerts/")) return Response.json({ features: [alert("Tornado Warning", "MOB"), alert("Winter Storm Warning", "MPX"), alert("Flood Warning", "SJU", "PRC001")] });
      if (url.includes("/MOB/")) return new Response("", { status: 500 });
      if (url.includes("/download/")) return new Response(new Uint8Array(10), { headers: { "content-type": "image/png" } });
      if (url.endsWith("/weatherstories")) return Response.json({ stories: [raw()] });
      return Response.json({ name: "Twin Cities, MN" });
    };
    const said: string[] = [];
    const stories = await officeStories({ get, studio, look: fine, save: () => {} }, NOW, (l) => said.push(l));
    expect(said).toHaveLength(1);
    expect(stories.map((s) => s.title)).toEqual(["Twin Cities, MN: Heavy Snow Tonight"]);
    const [item] = officeStoryItems(JSON.parse(JSON.stringify({ offices: stories })));
    expect(item).toMatchObject({ publisher: "NWS Twin Cities, MN", url: "https://www.weather.gov/mpx", topics: ["winter"], picture: { credit: "National Weather Service, Twin Cities, MN", alt: "A map of snow amounts." } });
  });

  describe("a picture with somebody else's photo or name in it", () => {
    // Topeka's story of December 23: its picture holds a photo from the state's road cameras, and nothing in its text or description says so.
    const TOPEKA = "While an initial band of snow is exiting northeast Kansas, the main snow band is beginning to move into central Kansas. Snow rates of 0.5 to 1 inch per hour will be possible through 8 AM as this band of heavy snow moves east. Travel impacts and delays are expected. If you must travel, allow for extra time and slow down.";
    const office = (stories: object[], picture = () => new Response(new Uint8Array(10), { headers: { "content-type": "image/png" } })) => async (url: string) => {
      if (url.includes("/alerts/")) return Response.json({ features: [alert("Winter Storm Warning", "TOP")] });
      if (url.includes("/download/")) return picture();
      if (url.endsWith("/weatherstories")) return Response.json({ stories });
      return Response.json({ name: "Topeka, KS" });
    };
    const run = async (get: (url: string) => Promise<Response>, look: () => Promise<string | null>) => {
      const saved: string[] = [];
      const said: string[] = [];
      return { stories: await officeStories({ get, studio, look, save: (name) => saved.push(name) }, NOW, (l) => said.push(l)), saved, said };
    };

    it("is never kept: the office's text goes out without it", async () => {
      const { stories, saved, said } = await run(office([raw({ description: TOPEKA })]), async () => "a photograph: a road camera");
      expect(saved).toEqual([]);
      expect(said).toEqual([expect.stringContaining("a photograph: a road camera")]);
      expect(stories).toHaveLength(1);
      expect(officeStoryItems(JSON.parse(JSON.stringify({ offices: stories })))[0]).toMatchObject({ title: "Topeka, KS: Heavy Snow Tonight", picture: null });
      expect(picturesUsed({ updated: "", stories: [], offices: stories }).size).toBe(0);
    });

    it("is left out as well when nobody could look at it, or it didn't come", async () => {
      const failed = await run(office([raw({ description: TOPEKA })]), async () => Promise.reject(new Error("529 overloaded")));
      expect([failed.saved, failed.stories[0]!.picture]).toEqual([[], null]);
      const gone = await run(office([raw({ description: TOPEKA })], () => new Response("", { status: 500 })), fine);
      expect([gone.saved, gone.stories[0]!.picture]).toEqual([[], null]);
    });

    it("makes room for the office's next story when it has a picture that may be shown, or the text alone says too little", async () => {
      const looks = [async () => "a photograph: a road", fine];
      const next = await run(office([raw({ order: 0, description: TOPEKA }), raw({ order: 1, title: "Snow Timing" })]), () => looks.shift()!());
      expect(next.stories.map((s) => [s.title, s.picture !== null])).toEqual([["Topeka, KS: Snow Timing", true]]);
      expect((await run(office([raw()]), async () => "a photograph: a road")).stories).toEqual([]);
    });
  });

  it("keeps the ones of other offices until their forecast is over", () => {
    const kept = (office: string, published: string, ends = "2026-12-24T00:00:00Z") => ({ id: `${office}-${published}`, office, published, ends }) as OfficeStory;
    const out = mergeOffices([kept("MPX", "2026-12-22T01:00:00Z"), kept("BUF", "2026-12-22T02:00:00Z"), kept("DMX", "2026-12-22T03:00:00Z", "2026-12-23T06:00:00Z")], [kept("MPX", "2026-12-23T01:00:00Z")], NOW);
    expect(out.map((s) => s.id)).toEqual(["MPX-2026-12-23T01:00:00Z", "BUF-2026-12-22T02:00:00Z"]);
    expect(mergeOffices(Array.from({ length: 30 }, (_, i) => kept(`A${i}`, "2026-12-22T01:00:00Z")), [], NOW)).toHaveLength(KEEP);
  });
});
