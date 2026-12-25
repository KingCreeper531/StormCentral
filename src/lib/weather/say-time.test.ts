import { afterEach, describe, expect, it } from "vitest";
import "../i18n/all";
import { setTimePrefs } from "../clock";
import { translator } from "../i18n/core";
import { atHour, hourIn, oneStop, withArticle } from "./say-time";
import { hourSpan } from "./say-hours";

const en = translator("en");
const es = translator("es");
/** The zone of whoever runs the tests, so no zone name is added. */
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = (h: number, m = 0) => new Date(2026, 3, 19, h, m).getTime();
/** Engines differ in the space before "PM" and inside "p. m.". */
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, " ").replace(/([ap])\.m\./g, "$1. m.");

afterEach(() => setTimePrefs({ clock: "auto", zone: "auto" }));

describe("hourIn", () => {
  it("drops the minutes on the hour, and says noon and midnight", () => {
    expect(plain(hourIn(HERE, at(15), en))).toBe("3 PM");
    expect(plain(hourIn(HERE, at(19, 45), en))).toBe("7:45 PM");
    expect(hourIn(HERE, at(12), en)).toBe("noon");
    expect(hourIn(HERE, at(0), en)).toBe("midnight");
    expect(plain(hourIn(HERE, at(12, 30), en))).toBe("12:30 PM");
  });

  it("keeps the minutes on a 24-hour clock", () => {
    setTimePrefs({ clock: "24" });
    expect(hourIn(HERE, at(15), en)).toBe("15:00");
    expect(hourIn(HERE, at(12), en)).toBe("12:00");
    expect(hourIn(HERE, at(0), en)).toMatch(/^0?0:00$/);
    expect(hourIn(HERE, at(15), es)).toBe("15:00");
  });

  it("names the zone when the place's clock isn't the device's, also with noon", () => {
    const zone = HERE === "Asia/Tokyo" ? "America/Chicago" : "Asia/Tokyo";
    const noonThere = Date.UTC(2026, 3, 19, HERE === "Asia/Tokyo" ? 17 : 3);
    expect(hourIn(zone, noonThere, en)).toMatch(/^noon (GMT\+9|JST|CDT)$/);
    expect(plain(hourIn(zone, noonThere + 3 * 3_600_000, en))).toMatch(/^3 PM (GMT\+9|JST|CDT)$/);
    setTimePrefs({ zone: "device" });
    expect(hourIn(zone, noonThere, en)).not.toMatch(/GMT|JST|CDT/);
  });

  it("never shows a broken time for a zone name it doesn't know", () => {
    expect(hourIn("Nowhere/Land", at(15), en)).toMatch(/\d/);
  });

  it("keeps half-hour zones to the minute", () => {
    // 10:00 UTC is 3:30 PM in India.
    expect(plain(hourIn("Asia/Kolkata", Date.UTC(2026, 3, 19, 10), en))).toMatch(/^3:30 PM/);
  });
});

describe("Spanish", () => {
  it("adds the article, la for one o'clock", () => {
    expect(plain(atHour(HERE, at(15), es))).toBe("las 3 p. m.");
    expect(plain(atHour(HERE, at(13), es))).toBe("la 1 p. m.");
    expect(plain(atHour(HERE, at(13, 15), es))).toBe("la 1:15 p. m.");
    expect(plain(atHour(HERE, at(12), es))).toBe("las 12 p. m.");
    expect(plain(atHour(HERE, at(10), es))).toBe("las 10 a. m.");
    expect(plain(atHour(HERE, at(15), en))).toBe("3 PM");
    setTimePrefs({ clock: "24" });
    expect(atHour(HERE, at(13), es)).toBe("las 13:00");
    expect(withArticle("01:00", es)).toBe("la 01:00");
  });
});

describe("oneStop", () => {
  it("takes the second dot off a sentence ending in a Spanish time", () => {
    expect(oneStop("Emitido a las 7:21 p.m..")).toBe("Emitido a las 7:21 p.m.");
    expect(oneStop("Hasta las 7 p. m.. Luego seco.")).toBe("Hasta las 7 p. m. Luego seco.");
    expect(oneStop("Issued 7:21 PM.")).toBe("Issued 7:21 PM.");
    expect(oneStop("Read on...")).toBe("Read on...");
  });
});

describe("hourSpan", () => {
  const span = (a: number, b: number, t = en, o = {}) => plain(hourSpan(HERE, a, b, t, o));
  it("says AM or PM once when both share it", () => {
    expect(span(at(19, 45), at(20, 15))).toBe("7:45 to 8:15 PM");
    expect(span(at(11), at(14))).toBe("11 AM to 2 PM");
    expect(span(at(12), at(15))).toBe("noon to 3 PM");
    expect(span(at(9), at(12))).toBe("9 AM to noon");
    expect(span(at(23, 45), at(24, 15))).toBe("11:45 PM to 12:15 AM");
    expect(span(at(13), at(18), en, { from: true })).toBe("from 1 to 6 PM");
  });
  it("works on a 24-hour clock and in Spanish", () => {
    expect(span(at(19, 45), at(20, 15), es)).toBe("de 7:45 a 8:15 p. m.");
    expect(span(at(11), at(14), es, { from: true })).toBe("de 11 a. m. a 2 p. m.");
    setTimePrefs({ clock: "24" });
    expect(span(at(19, 45), at(20, 15))).toBe("19:45 to 20:15");
  });
  it("names another zone once, at the end", () => {
    const zone = HERE === "Asia/Tokyo" ? "America/Chicago" : "Asia/Tokyo";
    const t0 = Date.UTC(2026, 3, 19, HERE === "Asia/Tokyo" ? 18 : 4);
    expect(plain(hourSpan(zone, t0, t0 + 2 * 3_600_000, en))).toMatch(/^1 to 3 PM (GMT\+9|JST|CDT)$/);
  });
});
