import { describe, expect, it } from "vitest";
import type { Forecast } from "./api/open-meteo";
import type { SnowRange } from "./snow";
import { besideWarnings, namedSnow } from "./snow-warning";

const what = (text: string) => `* WHAT...${text}\n\n* WHERE...Above 2000 feet, 30 to 40 inches of rock.\n\n* WHEN...Until 7 AM.`;

describe("the snow a warning names", () => {
  it.each([
    ["Heavy snow. Additional snow accumulations between 4 and 8 inches. Winds gusting as high as 40 mph.", 4, 8],
    ["Heavy lake effect snow expected. Total snow accumulations 8 to 14 inches\nin the most persistent lake snows, with very localized amounts of 15\nto 20 inches possible.", 8, 14],
    ["Heavy mixed precipitation. Additional snow accumulations 8 to 17 inches in the western half of the county and 3 to 8 inches in the east half. Ice accumulations around a light glaze.", 3, 17],
    ["Snow expected. Total snow accumulations 1 to 4 inches in the valleys. 6 to 12 inches in the mountains.", 1, 12],
    ["Heavy snow expected. Total snow accumulations up to 1 to 2 feet.", 12, 24],
    ["For the Sierra, total snow accumulations of 1 to 3 feet above 5000' and up to 1 foot between 4000 to 5000 feet.", 12, 36],
    ["Heavy snow possible above 3500 ft. Total snow accumulations between 8 and 14 inches possible.", 8, 14],
    ["Snow. Additional snow accumulations up to two inches. Winds gusting as high as 35 mph.", 0, 2],
    ["Blizzard conditions. Additional snow accumulations around 1 inch.", 1, 1],
    ["Light snow. Total accumulation less than 1 inch.", 0, 1],
    ["Snow accumulations 3 to 8 inches mainly west of Highway 395, with up to 12 inches near the crest.", 3, 12],
    ["Snow accumulations between 3 and 7 inches. Wave heights 2 to 5 feet on Lake Tahoe.", 3, 7],
    ["Snow accumulations between 6 and 12 inches today in addition to the 10 to 20 inches of snowfall yesterday.", 6, 12],
    ["Total snow accumulations up to one inch and radial ice accumulations of a trace to 0.05 inches.", 0, 1],
    ["Ice accumulations of 1 to 2 inches and snow accumulations of 3 to 5 inches.", 3, 5],
    ["Heavy mixed precipitation. Total snow and sleet accumulations between 10 and 15 inches and ice accumulations around a light glaze.", 10, 15],
    ["Sleet and snow accumulations of 2 to 4 inches.", 2, 4],
    ["Heavy snow. Total snow accumulations of 6 inches or more.", 6, Infinity],
    ["Total snow accumulations of 6 to 10 inches or more possible.", 6, Infinity],
    ["Snow accumulations of at least 8 inches.", 8, Infinity],
    ["Snow accumulations in excess of 1 foot.", 12, Infinity],
    ["Snow accumulations of 5 or more inches.", 5, Infinity],
    ["Sleet accumulations of 1 to 2 inches, snow accumulations of 4 to 6 inches.", 4, 6],
    ["Snow accumulations of 4 to 6 inches and sleet accumulations up to one inch and ice accumulations of 1 to 2 inches.", 4, 6],
    ["Snow accumulations of 8 to 12 inches with snowfall rates in excess of 1 inch per hour.", 8, 12],
    ["Snowfall rates of 1 to 2 inches per hour, with total snow accumulations of 8 to 12 inches.", 8, 12],
    ["Snow falling at 1 to 2 inches per hour. Total snow accumulations of 8 to 12 inches.", 8, 12],
    ["Rain changing to snow with accumulations of 3 to 5 inches.", 3, 5],
    ["Snow accumulations up to one-half inch.", 0, 1],
    ["Snow accumulations of a half inch to 2 inches.", 0, 2],
    ["Total snow accumulations up to one and a half feet.", 0, 18],
    ["Total snow accumulations of 1 to 1 1/2 feet.", 12, 18],
    ["Snow accumulations up to around one inch.", 0, 1],
    ["Total snow accumulations of 4 to locally 8 inches.", 4, 8],
    ["Total snow accumulations of a half to locally one inch.", 0, 1],
    ["Total snow accumulations locally 2 to 5 inches expected.", 2, 5],
    ["Additional localized snow accumulations of up to 6 inches.", 0, 6],
    ["Total snow accumulations of 1 to 3, locally 4 or more, inches.", 1, 3],
    ["Total snow accumulations of 3 to 6 inches, locally 8 to 10 inches.", 3, 6],
    ["Total snow accumulations up to one inch, localized totals of 3 inches.", 0, 1],
    ["Total snow accumulations up to 6 inches, with 8 inches or more possible in the higher terrain.", 0, Infinity],
    ["Snow accumulations less than 2 inches. For the Winter Storm Watch, snow accumulations greater than 7 inches.", 0, Infinity],
  ])("%s", (text, from, to) => expect(namedSnow(what(text))).toEqual({ from, to }));

  it.each(["Ground blizzard conditions expected. Winds gusting as high as 90 mph.", "Freezing rain expected. Total ice accumulations up to three hundreths of an inch.", "The Winter Storm Warning has been replaced."])("none: %s", (text) => expect(namedSnow(what(text))).toBeNull());
});

const DAY = 86_400;
const T0 = Date.parse("2026-12-24T05:00:00Z") / 1000;
const f = { daily: { time: [0, 1, 2, 3].map((d) => T0 + d * DAY) } } as unknown as Forecast;
const snow = (ahead: 1 | 2, inches: number): SnowRange => ({ day: ahead, ahead, amount: inches * 2.54, from: 0, to: inches * 5 });
const alert = (inches: string, ends: string, event = "Winter Storm Warning") => ({ event, description: what(`Heavy snow. Total snow accumulations ${inches}.`), effective: "2026-12-24T10:00:00Z", expires: "2026-12-24T18:00:00Z", ends });
const days = (r: SnowRange[]) => r.map((x) => x.ahead);

describe("our snow beside a warning", () => {
  const both = [snow(1, 6), snow(2, 3)];
  it("stays where it is within what the warning names", () => expect(days(besideWarnings(both, [alert("8 to 14 inches", "2026-12-27T00:00:00Z")], f))).toEqual([1, 2]));
  it("is left out where it says less, or more", () => {
    expect(besideWarnings(both, [alert("10 to 14 inches", "2026-12-27T00:00:00Z")], f)).toEqual([]);
    expect(besideWarnings(both, [alert("4 to 8 inches", "2026-12-27T00:00:00Z")], f)).toEqual([]);
  });
  it("is marked on the days it covers", () => {
    expect(besideWarnings(both, [alert("4 to 8 inches", "2026-12-26T03:00:00Z")], f).map((r) => !!r.named)).toEqual([true, false]);
    expect(besideWarnings(both, [], f).some((r) => r.named)).toBe(false);
  });
  it("stays on the days after the warning", () => expect(days(besideWarnings(both, [alert("8 to 14 inches", "2026-12-26T03:00:00Z")], f))).toEqual([2]));
  it("stays beside warnings that name no snow or are for something else", () => {
    expect(days(besideWarnings(both, [{ ...alert("", "2026-12-27T00:00:00Z"), description: what("Blowing snow. Winds gusting as high as 70 mph.") }], f))).toEqual([1, 2]);
    expect(days(besideWarnings(both, [alert("1 to 2 inches", "2026-12-27T00:00:00Z", "Flood Watch")], f))).toEqual([1, 2]);
  });
});
