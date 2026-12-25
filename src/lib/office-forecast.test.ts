import { describe, expect, it } from "vitest";
import real from "./__fixtures__/zfp-ppg.json";
import { inSamoa, parseOffice } from "./office-forecast";

const PAGO = { lat: -14.28, lon: -170.7 };
const parse = (text: string, at = PAGO) => parseOffice(text, real.issuanceTime, at);
/** With other periods in place of the real ones. */
const said = (periods: string) => real.productText.replace(/^\.REST OF TONIGHT[\s\S]*?(?=^\$\$)/m, `${periods}\n\n`);

describe("what the office in Pago Pago wrote on December 24, 2026", () => {
  it("is read by its days, groups as groups, with every sentence as it stands", () => {
    const f = parse(real.productText)!;
    expect(f.periods.map((p) => p.name)).toEqual(["Rest of tonight", "Christmas Day", "Friday night", "Saturday and Saturday night", "Sunday through Tuesday", "Tuesday night through Thursday"]);
    expect(f.periods[1]).toEqual({ name: "Christmas Day", text: "Mostly cloudy. Numerous showers. Highs around 88. East winds around 15 mph.", high: 88, low: null });
    // Neither the tides nor the same again in Samoan.
    expect(f.periods.at(-1)!.text).toBe("Mostly cloudy. Scattered showers. Lows in the upper 70s. Highs in the upper 80s. East winds around 15 mph.");
  });
  it("has a high or a low only where the text gives the number", () => {
    expect(parse(real.productText)!.periods.map((p) => [p.high, p.low])).toEqual([[null, 80], [88, null], [null, 79], [null, null], [null, null], [null, null]]);
    for (const text of ["Highs 86 to 90.", "Highs around 86 to 88.", "Highs in the mid 80s.", "Highs around 180th."]) expect(parse(said(`.TODAY...${text}`))!.periods[0]!.high, text).toBeNull();
  });
  it("is for all the islands it names, and for none it doesn't", () => {
    const [manua, swains, rose] = [{ lat: -14.23, lon: -169.45 }, { lat: -11.05, lon: -171.08 }, { lat: -14.55, lon: -168.15 }];
    for (const at of [manua, swains, rose]) expect(parse(real.productText, at)!.periods).toHaveLength(6);
    const apart = real.productText.replace("ASZ001>004-", "ASZ001-002-");
    expect([PAGO, manua, swains, rose].map((at) => parse(apart, at) != null)).toEqual([true, true, false, false]);
  });
});

it("a text that isn't written the usual way is given whole, not in part", () => {
  const f = parse(said(".TODAY...Sunny. Highs around 88.\n.Tonight: showers."))!;
  expect(f.periods).toEqual([]);
  expect(f.text).toContain("Tonight: showers.");
  expect(parse(said("The forecast is late today."))).toMatchObject({ periods: [], text: "The forecast is late today." });
  expect(parse("no forecast")).toBeNull();
  // A headline above it isn't a day.
  expect(parse(said("...FLASH FLOOD WATCH THROUGH FRIDAY...\n\n.TODAY...Rain."))!.periods.map((p) => p.name)).toEqual(["Today"]);
});

it("is only for American Samoa", () => {
  expect([PAGO, { lat: -11.05, lon: -171.08 }, { lat: -13.83, lon: -171.77 }, { lat: 13.47, lon: 144.75 }].map(inSamoa)).toEqual([true, true, false, false]);
});
