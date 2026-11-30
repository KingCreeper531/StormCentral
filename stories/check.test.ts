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
