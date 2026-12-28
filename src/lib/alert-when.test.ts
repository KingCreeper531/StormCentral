import { afterAll, describe, expect, it, vi } from "vitest";
import "./i18n/all";
import { startsAt, whenText } from "./alert-when";
import { begunFirst, whenLine } from "./alert-when-line";
import { translator } from "./i18n/core";

// The place's zone is the device's: clock times come without its name.
vi.stubEnv("TZ", "America/Chicago");
afterAll(() => vi.unstubAllEnvs());

/** Narrow no-break spaces in clock times read as plain ones. */
const plain = (s: string | null) => (s ?? "").replace(/[\u202f\u00a0]/g, " ");
const ZONE = "America/Chicago";
const en = translator("en");
const es = translator("es");
/** Tuesday, December 22, 2026, 2:16 PM in Laredo, Texas. */
const NOW = Date.parse("2026-12-22T20:16:00Z");
/** The Red Flag Warning Corpus Christi sent that afternoon for the next day. */
const redFlag = { onset: "2026-12-23T06:00:00-06:00", ends: "2026-12-23T18:00:00-06:00", expires: "2026-12-23T03:00:00-06:00", headline: null, description: "" };

describe("whenText", () => {
  it("says when an alert sent ahead of time begins, and the day only once", () => {
    expect(plain(whenText(redFlag, ZONE, NOW, en))).toBe("from Wed 6:00 AM until 6:00 PM");
    expect(plain(whenText(redFlag, ZONE, NOW, es))).toMatch(/^desde el mié\.? a las 6:00 a\. ?m\. hasta las 6:00 p\. ?m\.$/);
    expect(plain(whenLine(redFlag, ZONE, NOW, en))).toBe("From Wed 6:00 AM until 6:00 PM");
  });
  it("says the color of one of Canada's in words first, since its color alone can't", () => {
    const squall = { ...redFlag, onset: undefined, source: "eccc" as const, severity: "Severe" };
    expect(plain(whenText(squall, ZONE, NOW, en))).toBe("orange, until Wed 6:00 PM");
    expect(plain(whenLine({ ...squall, severity: "Extreme" }, ZONE, NOW, en))).toBe("Red, until Wed 6:00 PM");
    expect(plain(whenLine({ ...squall, severity: "Moderate" }, ZONE, NOW, es))).toMatch(/^Nivel amarillo, hasta /);
    expect(plain(whenLine({ ...squall, severity: "Minor" }, ZONE, NOW, en))).toBe("Until Wed 6:00 PM");
    expect(plain(whenLine({ ...squall, source: "nws" }, ZONE, NOW, en))).toBe("Until Wed 6:00 PM");
    expect(whenText({ ...squall, ends: null, expires: "" }, ZONE, NOW, en)).toBe("orange");
  });
  it("names both days when it ends on another", () => {
    const storm = { ...redFlag, onset: "2026-12-23T00:00:00-06:00", ends: "2026-12-24T12:00:00-06:00" };
    expect(plain(whenText(storm, ZONE, NOW, en))).toBe("from Wed 12:00 AM until Thu 12:00 PM");
  });
  it("names an end at midnight by the day that ends with it", () => {
    const wind = { ...redFlag, onset: undefined };
    const ends = (at: string, now = NOW, onset?: string) => (t: typeof en) => plain(whenText({ ...wind, onset, ends: at }, ZONE, now, t));
    expect(ends("2026-12-23T00:00:00-06:00")(en)).toBe("until midnight tonight");
    expect(ends("2026-12-23T00:00:00-06:00")(es)).toBe("hasta la medianoche de hoy");
    expect(ends("2026-12-26T00:00:00-06:00")(en)).toBe("until midnight Friday");
    expect(ends("2026-12-26T00:00:00-06:00")(es)).toBe("hasta la medianoche del viernes");
    expect(ends("2026-12-24T00:00:00-06:00", NOW, "2026-12-23T06:00:00-06:00")(en)).toBe("from Wed 6:00 AM until midnight");
    expect(ends("2026-12-23T00:00:00-06:00", NOW, "2026-12-22T18:00:00-06:00")(en)).toBe("from 6:00 PM until midnight tonight");
    expect(ends("2027-01-05T00:00:00-06:00")(en)).toBe("until midnight Jan 4");
    // Seen from another zone, the clock is named as always.
    expect(plain(whenText({ ...wind, ends: "2026-12-23T00:00:00-08:00" }, "America/Los_Angeles", NOW, en))).toBe("until midnight tonight PST");
  });
  it("leaves today's day out", () => {
    expect(plain(whenText({ ...redFlag, onset: "2026-12-22T18:00:00-06:00", ends: "2026-12-22T22:00:00-06:00" }, ZONE, NOW, en))).toBe("from 6:00 PM until 10:00 PM");
  });
  it("only gives the end once it has begun, or when no start is known", () => {
    const later = Date.parse(redFlag.onset) + 60_000;
    expect(plain(whenText(redFlag, ZONE, later, en))).toBe("until 6:00 PM");
    expect(startsAt(redFlag, later)).toBeNull();
    expect(plain(whenText({ ...redFlag, onset: undefined }, ZONE, NOW, en))).toBe("until Wed 6:00 PM");
    expect(startsAt({ onset: "soon" }, NOW)).toBeNull();
  });
  it("handles an alert without an end", () => {
    const open = { ...redFlag, ends: null, description: "...IN EFFECT UNTIL FURTHER NOTICE..." };
    expect(plain(whenText(open, ZONE, NOW, en))).toBe("from Wed 6:00 AM until further notice");
    expect(plain(whenText({ ...redFlag, ends: null, expires: "" }, ZONE, NOW, en))).toBe("from Wed 6:00 AM");
    expect(whenText({ ...redFlag, onset: undefined, ends: null, expires: "" }, ZONE, NOW, en)).toBeNull();
    // A flood's message can expire before the water rises: that isn't its end.
    expect(plain(whenText({ ...redFlag, onset: "2026-12-24T10:00:00-06:00", ends: null, expires: "2026-12-22T22:30:00-06:00" }, ZONE, NOW, en))).toBe("from Thu 10:00 AM");
  });
});

describe("begunFirst", () => {
  it("puts what's going on before what's to come, and the soonest first", () => {
    const [now, soon, late] = [{ onset: undefined }, { onset: "2026-12-23T00:00:00Z" }, { onset: "2026-12-24T00:00:00Z" }];
    expect([late, soon, now].sort(begunFirst(NOW))).toEqual([now, soon, late]);
  });
});
