import { describe, expect, it } from "vitest";
import real from "./__fixtures__/zfp-ppg.json";
import runOn from "./__fixtures__/zfp-ppg-run-on.json";
import { dayName, inSamoa, officeLate, parseOffice } from "./office-forecast";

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
    for (const text of ["Highs 86 to 90.", "Highs around 86 to 88.", "Highs in the mid 80s.", "Highs around 180th.", "Highs around 88 interior and around 80 coast."]) expect(parse(said(`.TODAY...${text}`))!.periods[0]!.high, text).toBeNull();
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
  // A headline above it isn't a day, and isn't lost.
  expect(parse(said("...FLASH FLOOD WATCH THROUGH FRIDAY...\n\n.TODAY...Rain."))).toMatchObject({ above: ["FLASH FLOOD WATCH THROUGH FRIDAY"], periods: [{ name: "Today" }] });
});

it("is only for American Samoa", () => {
  expect([PAGO, { lat: -11.05, lon: -171.08 }, { lat: -13.83, lon: -171.77 }, { lat: 13.47, lon: 144.75 }].map(inSamoa)).toEqual([true, true, false, false]);
});

/** Letters and figures only, in order. */
const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g)!.join(" ");

describe("the text of December 20, 2026, in which the office left out the end of the English part", () => {
  const f = parseOffice(runOn.productText, runOn.issuanceTime, PAGO)!;
  it("has neither the tides nor the days in Samoan, and its headline above them", () => {
    expect(runOn.productText).toMatch(/^&&/m);
    expect(f.above).toEqual(["A High Surf Advisory remains in effect"]);
    expect(f.periods.map((p) => p.text).join(" ")).not.toMatch(/tide|savili/i);
  });
  it.each([["this one", runOn], ["the one of December 24", real]])("%s is there with every word up to its first end mark, and none more", (_, { productText, issuanceTime }) => {
    const { above, periods } = parseOffice(productText, issuanceTime, PAGO)!;
    const written = productText.replace(/^[\s\S]*?\nASZ[\s\S]*?\n\s*\n/, "").replace(/^(?:\$\$|&&)[\s\S]*/m, "");
    expect(words([...above, ...periods.flatMap((p) => [p.name, p.text])].join(" "))).toBe(words(written));
  });
  it.each(["Tides at Pago Pago Harbor", "Tala o le Tau mo Amerika Samoa"])("ends at %j too, should the other mark be missing as well", (line) => {
    expect(parse(said(`.TODAY...Rain.\n\n${line}\n\n.PO NANEI...Timu.`))!.periods.map((p) => p.name)).toEqual(["Today"]);
  });
});

describe("how long it is meant for", () => {
  const f = parse(real.productText)!;
  const at = (iso: string) => Date.parse(iso);
  it("is what the office says, across the end of a month too", () => {
    expect(f.until).toBe("2026-12-25T15:15:00.000Z");
    const eve = parseOffice(real.productText.replace("251515", "010330"), "2026-12-31T17:40:00Z", PAGO)!;
    expect(eve.until).toBe("2027-01-01T03:30:00.000Z");
    expect(parse(real.productText.replace("251515", "999999"))!.until).toBe("2026-12-25T22:03:00.000Z");
  });
  it("counts as late once the next one should be there: that took up to three hours", () => {
    expect([officeLate(f, at("2026-12-25T18:12:00Z")), officeLate(f, at("2026-12-25T19:00:00Z"))]).toEqual([false, true]);
  });
  it("its own time over, \"tonight\" names its day, and days with names stay as they are", () => {
    const names = (now: string) => f.periods.slice(0, 3).map((p) => dayName(f, p.name, at(now)));
    expect(names("2026-12-25T12:00:00Z")[0]).toBe("Rest of tonight");
    expect(names("2026-12-26T09:00:00Z")).toEqual(["Rest of tonight (Thursday)", "Christmas Day", "Friday night"]);
  });
});
