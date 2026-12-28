import { afterEach, describe, expect, it } from "vitest";
import type { Forecast } from "../api/open-meteo";
import { setTimePrefs } from "../clock";
import { translator } from "../i18n/core";
import { clockIn, dayFmtIn, issuedIn, untilIn } from "./view";
import { dailyTempRange, middayOf, todayIndex, withReading } from "./day-view";

afterEach(() => setTimePrefs({ zone: "auto" }));

/** A forecast with only daily rows (epoch s of the place's local midnights). */
const days = (time: number[], tMin: (number | null)[] = [], tMax: (number | null)[] = []) => ({ daily: { time, tMin, tMax } }) as unknown as Forecast;
const s = (iso: string) => Date.parse(iso) / 1000;

const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = Date.parse("2026-10-07T19:37:00Z");
const plain = (tz: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(at);
// A zone whose clock never matches the device's (offsets differ by 5:45 or 5:30).
const elsewhere = plain("Asia/Kathmandu") === plain(device) ? "Asia/Kolkata" : "Asia/Kathmandu";

describe("clockIn's zone names", () => {
  it("are the ones people use on Guam and in Newfoundland, winter and summer", () => {
    const at = (zone: string, iso: string) => clockIn(zone, iso, "en-US").replace(/\s/g, " ");
    expect(at("Pacific/Guam", "2026-12-24T04:25:00Z")).toBe("2:25 PM ChST");
    expect(at("America/St_Johns", "2026-12-24T04:25:00Z")).toBe("12:55 AM NST");
    expect(at("America/St_Johns", "2026-07-24T04:25:00Z")).toBe("1:55 AM NDT");
    // No short name in English: the offset stays whole.
    expect(at("Europe/Berlin", "2026-12-24T04:25:00Z")).toBe("5:25 AM GMT+1");
  });
});

describe("clockIn", () => {
  it("formats in the given zone and omits the zone when the device clock agrees", () => {
    expect(clockIn(device, at)).toBe(plain(device));
    expect(clockIn(undefined, at)).toBe(plain(device));
  });

  it("names the zone when the location's clock differs from the device's", () => {
    const s = clockIn(elsewhere, at);
    expect(s.startsWith(plain(elsewhere))).toBe(true);
    expect(s.length).toBeGreaterThan(plain(elsewhere).length);
  });

  it("names the device's zone while the place's isn't known, unless the device's was asked for", () => {
    const s = clockIn(null, at);
    expect(s.startsWith(plain(device))).toBe(true);
    expect(s.length).toBeGreaterThan(plain(device).length);
    setTimePrefs({ zone: "device" });
    expect(clockIn(null, at)).toBe(plain(device));
  });

  it("tells the two 1 o'clocks apart when daylight saving ends, and names no zone around them", () => {
    setTimePrefs({ zone: "auto" });
    const local = (iso: string) => clockIn("America/Chicago", iso, "en-US").replace(/\s/g, " ");
    expect(local("2026-11-01T06:18:00Z")).toBe("1:18 AM CDT");
    expect(local("2026-11-01T07:15:00Z")).toBe("1:15 AM CST");
    const alike = new Date("2026-11-01T05:30:00Z").getTimezoneOffset() === 300;
    expect(local("2026-11-01T05:30:00Z")).toBe(alike ? "12:30 AM" : "12:30 AM CDT");
    expect(local("2026-11-01T08:15:00Z").startsWith("2:15 AM")).toBe(true);
  });

  it("accepts ISO strings and Dates, and survives an unknown zone", () => {
    expect(clockIn(elsewhere, new Date(at).toISOString())).toBe(clockIn(elsewhere, new Date(at)));
    expect(clockIn("Not/AZone", at)).toBe(plain(device));
  });
});

describe("withReading", () => {
  const T = s("2026-12-22T19:00Z");
  const of = (temp: number | null, time: number) => ({ current: { temp, time }, hourly: { time: [T - 3600, T, T + 3600], temp: [18.9, 19.4, 20.6], feelsLike: [18, 9, 20], wind10: [1, 2, 3], dir10: [10, 20, 30], gust10: [4, 5, 6] } }) as unknown as Forecast;
  const late = (T + 59 * 60) * 1000;

  it("puts the reading in the hour that is running, and changes nothing else", () => {
    const f = of(21.1, T + 45 * 60);
    expect(withReading(f, late).hourly.temp).toEqual([18.9, 21.1, 20.6]);
    expect(withReading(f, late).hourly.time).toBe(f.hourly.time);
    expect(f.hourly.temp).toEqual([18.9, 19.4, 20.6]);
  });

  it("and what it feels like and the wind, as the big figures above have them", () => {
    const f = of(17.2, T + 45 * 60);
    Object.assign(f.current, { feelsLike: 17.2, windSpeed: 7, windDir: 200, windGust: 12 });
    // This hour's strongest gust stands at its end.
    expect(withReading(f, late).hourly).toMatchObject({ feelsLike: [18, 17.2, 20], wind10: [1, 7, 3], dir10: [10, 200, 30], gust10: [4, 5, 12] });
    // The hour's figure is its strongest: a lull now doesn't take it away.
    f.hourly.gust10[2] = 20;
    expect(withReading(f, late).hourly.gust10).toEqual([4, 5, 20]);
    // A cold front: 23° when the hour began.
    Object.assign(f.current, { temp: -5, feelsLike: -14 });
    expect(withReading(f, late).hourly).toMatchObject({ temp: [18.9, -5, 20.6], feelsLike: [18, -14, 20] });
  });

  it("leaves the forecast alone without a recent reading, or outside its hours", () => {
    for (const f of [of(21.1, T - 3600), of(null, T + 45 * 60), of(21.1, Number.NaN)]) expect(withReading(f, late)).toBe(f);
    const f = of(21.1, T + 3 * 3600);
    expect(withReading(f, (T + 3 * 3600) * 1000)).toBe(f);
  });
});

describe("todayIndex", () => {
  it("ends each day where the next starts, across DST changes", () => {
    // Chicago: Nov 1 2026 is 25 hours long (CDT → CST).
    const fall = days([s("2026-10-31T05:00Z"), s("2026-11-01T05:00Z"), s("2026-11-02T06:00Z"), s("2026-11-03T06:00Z")]);
    expect(todayIndex(fall, Date.parse("2026-11-02T05:30Z"))).toBe(1); // 11:30 PM CST on Nov 1
    expect(todayIndex(fall, Date.parse("2026-11-02T06:30Z"))).toBe(2);
    // Mar 14 2027 is 23 hours long (CST → CDT).
    const spring = days([s("2027-03-13T06:00Z"), s("2027-03-14T06:00Z"), s("2027-03-15T05:00Z")]);
    expect(todayIndex(spring, Date.parse("2027-03-15T05:30Z"))).toBe(2); // 12:30 AM CDT on Mar 15
    expect(todayIndex(spring, Date.parse("2027-03-15T04:30Z"))).toBe(1);
    // The last day still lasts 24 hours.
    expect(todayIndex(spring, Date.parse("2027-03-15T20:00Z"))).toBe(2);
  });
});

describe("middayOf", () => {
  it("names each day once in the week before the clocks go back", () => {
    // Asked on Oct 30, 2026: every day cut at UTC-4, so Monday, Nov 2 begins on Sunday at 11 PM in New York.
    const cut = ["2026-10-30T04:00Z", "2026-10-31T04:00Z", "2026-11-01T04:00Z", "2026-11-02T04:00Z", "2026-11-03T04:00Z"].map(s);
    const names = dayFmtIn("America/New_York", { weekday: "short" }, "en-US");
    expect(cut.map((d) => names.format(middayOf(d)))).toEqual(["Fri", "Sat", "Sun", "Mon", "Tue"]);
    // The week after, the days before the change begin at 1 AM.
    expect(names.format(middayOf(s("2026-10-31T05:00Z")))).toBe("Sat");
  });
});

describe("dailyTempRange", () => {
  it("leaves out days without values", () => {
    const f = days([0, 1, 2, 3], [5, 3, null, null], [12, 15, null, null]);
    expect(dailyTempRange(f, [0, 1, 2, 3])).toEqual({ min: 3, max: 15 });
    expect(dailyTempRange(f, [2, 3])).toBeNull();
    // Below freezing all week: a missing day doesn't count as 0°.
    expect(dailyTempRange(days([0, 1], [-12, null], [-4, null]), [0, 1])).toEqual({ min: -12, max: -4 });
  });
});

describe("dayFmtIn", () => {
  // Tokyo's Thursday, Oct 22 2026, starts at 15:00 UTC on Wednesday.
  const thursday = Date.parse("2026-10-21T15:00:00Z");

  it("names the place's day even with the device's time zone chosen", () => {
    setTimePrefs({ zone: "device" });
    expect(dayFmtIn("Asia/Tokyo", { weekday: "short" }, "en-US").format(thursday)).toBe("Thu");
    expect(dayFmtIn("Asia/Tokyo", { month: "short", day: "numeric" }, "en-US").format(thursday)).toBe("Oct 22");
  });

  it("survives an unknown zone", () => {
    expect(dayFmtIn("Not/AZone", { weekday: "short" }, "en-US").format(thursday)).toBe(new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(thursday));
  });
});

describe("untilIn", () => {
  const en = translator("en");
  const es = translator("es");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Monday Dec 21 2026, 10:00 in the test machine's zone.
  const now = new Date(2026, 11, 21, 10).getTime();
  const at = (day: number, hour: number, min = 0) => new Date(2026, 11, day, hour, min);
  // The spaces in Spanish times differ between ICU versions.
  const plain = (s: string) => s.replace(/\s/g, " ").replace(/([ap])\. ?m\./, "$1. m.");

  it("gives the day only when it isn't today", () => {
    expect(plain(untilIn(zone, at(21, 17, 45), now, en))).toBe("5:45 PM");
    expect(plain(untilIn(zone, at(23, 12), now, en))).toBe("Wed 12:00 PM");
    expect(plain(untilIn(zone, new Date(2027, 0, 4, 12), now, en))).toBe("Jan 4 12:00 PM");
  });

  it("reads right after hasta and emitido in Spanish", () => {
    expect(plain(untilIn(zone, at(21, 17, 45), now, es))).toBe("las 5:45 p. m.");
    expect(plain(untilIn(zone, at(21, 13), now, es))).toBe("la 1:00 p. m.");
    expect(plain(untilIn(zone, at(23, 12), now, es))).toBe("el mié a las 12:00 p. m.");
    // "Hasta el mar" would be as far as the sea.
    expect(plain(untilIn(zone, at(22, 13), now, es))).toBe("el martes a la 1:00 p. m.");
    expect(plain(issuedIn(zone, at(21, 9), now, es))).toBe("a las 9:00 a. m.");
    expect(plain(issuedIn(zone, at(20, 9), now, es))).toBe("el dom a las 9:00 a. m.");
    expect(plain(issuedIn(zone, at(20, 9), now, en))).toBe("Sun 9:00 AM");
  });
});
