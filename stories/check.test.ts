import { describe, expect, it } from "vitest";
import { briefingNumbers, numbersIn, ungrounded } from "./check";
import type { Briefing } from "./collect";
import type { Story } from "./write";

const briefing: Briefing = {
  gathered: "2026-11-30T16:26:24.100Z",
  day: "Monday, November 30, 2026",
  sources: [],
  wildfires: [{ name: "Aspen Acres Fire", state: "CO", acres: 102007, percentContained: 96 }],
  stormReports: { window: "", tornado: 1, wind: 7, hail: 0, statesWithMostReports: ["KY"], statesWithTornadoReports: ["KY"], largestHail: null, strongestGust: { mph: 58, place: "Spriggs Mill, AR" } },
  missing: [],
};
const story = (paragraphs: string[]): Story => ({ headline: "Fire nearly contained", dek: "", topic: "fire", region: "Colorado", importance: 2, paragraphs, sources: ["nifc"] });

describe("the fact check", () => {
  it("reads numbers with thousands separators and decimals", () => {
    expect(numbersIn("102,007 acres, 2.7 inches and 58 mph")).toEqual(["102007", "2.7", "58"]);
  });

  it("passes a story whose numbers are all in the data", () => {
    const known = briefingNumbers(briefing);
    expect(ungrounded(story(["The Aspen Acres Fire has burned 102,007 acres and is 96% contained.", "A gust of 58 mph hit Spriggs Mill on November 30."]), known)).toEqual([]);
  });

  it("catches invented numbers, but lets small counts through", () => {
    const known = briefingNumbers(briefing);
    expect(ungrounded(story(["About 300,000 people lost power as 80 mph winds hit 3 states."]), known)).toEqual(["300000", "80"]);
  });
});

describe("publishing", async () => {
  const { mergeStories } = await import("./publish");
  const NOW = Date.parse("2026-11-30T22:30:00Z");
  const pub = (id: string, headline: string, published: string, importance = 3) => ({ id, headline, dek: "", topic: "flood" as const, region: "", importance, paragraphs: ["x"], published, sourceLinks: [] });

  it("adds new stories, skips repeats of the last 18 hours, and keeps a week", () => {
    const previous = [
      pub("a", "Rare high flash flood risk for Southern California coast on Tuesday", "2026-11-30T11:30:00Z"),
      pub("old", "Something from last week", "2026-11-22T11:30:00Z"),
    ];
    const fresh = [
      pub("b", "Rare flash flood risk for the Southern California coast Tuesday", "2026-11-30T22:25:00Z"),
      pub("c", "Blizzard warning for the northern Plains", "2026-11-30T22:25:00Z", 4),
    ];
    const out = mergeStories({ stories: previous }, fresh, [], NOW);
    expect(out.stories.map((s) => s.id)).toEqual(["c", "a"]);
    expect(out.updated).toBe(new Date(NOW).toISOString());
  });

  it("writes down the storms and fires a story names, for outlets' stories about the same ones", async () => {
    const { eventsOf } = await import("./publish");
    const b = {
      tropical: [{ name: "Hurricane Ida", stage: "", windMph: null, pressureMb: null, moving: null, basin: null }],
      wildfires: [{ name: "Aspen Acres Fire", state: "CO", acres: 1, percentContained: 1 }, { name: "Bench Fire", state: "OR", acres: 1, percentContained: 1 }],
    };
    expect(eventsOf({ headline: "Hurricane Ida nears Louisiana", dek: "" }, b)).toEqual(["storm:Ida"]);
    expect(eventsOf({ headline: "Aspen Acres Fire is 96% contained", dek: "" }, b)).toEqual(["fire:Aspen Acres Fire:Colorado"]);
    expect(eventsOf({ headline: "Snow in Maine", dek: "" }, b)).toEqual([]);
    // Two fires with one name are told apart by the state, or not at all.
    const twins = { tropical: [], wildfires: ["TX", "OR"].map((state) => ({ name: "Cedar Creek Fire", state, acres: 1, percentContained: 1 })) };
    expect(eventsOf({ headline: "Cedar Creek Fire grows in Oregon", dek: "" }, twins)).toEqual(["fire:Cedar Creek Fire:Oregon"]);
    expect(eventsOf({ headline: "Cedar Creek Fire grows", dek: "" }, twins)).toEqual([]);
  });

  it("knows which picture files are still in use", async () => {
    const { picturesUsed } = await import("./publish");
    const picture = (file: string) => ({ file, width: 1, height: 1, alt: "", caption: null, credit: "", creditUrl: null });
    const used = picturesUsed({ updated: "", stories: [{ ...pub("a", "A", ""), pictures: [picture("x"), picture("y")] }, pub("b", "B", "")], offices: [{ picture: picture("z") } as never] });
    expect([...used].sort()).toEqual(["x", "y", "z"].flatMap((f) => [`${f}-large.webp`, `${f}-medium.webp`, `${f}-small.webp`]));
  });
});
