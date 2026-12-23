import { describe, expect, it } from "vitest";
import { translator } from "./i18n/core";
import "./i18n/all";
import { BASES, type CheckReason, type ReportCheck } from "./report-check";
import { checkLabel, checkReasons } from "./report-check-text";
import { UNIT_PRESETS } from "./weather/units";

const en = translator("en");
const es = translator("es");
const us = UNIT_PRESETS.imperial;
const metric = UNIT_PRESETS.metric;
const AT = Date.parse("2026-05-17T22:40:00");
const check = (level: ReportCheck["level"], ...reasons: CheckReason[]): ReportCheck => ({ level, reasons });
const plain = (s: string[]) => s.map((x) => x.replace(/[\u00a0\u202f]/g, " "));

const ALL: CheckReason[] = [
  { kind: "official", type: "hail", km: 8, deg: 45, at: AT },
  { kind: "rotation", km: 4.8, deg: 270, at: AT },
  { kind: "hail", km: 4.8, deg: 270, at: AT, inches: 1.75 },
  { kind: "hail", km: 0.4, deg: 270, at: AT },
  { kind: "storm", km: 20, deg: 200, at: AT },
  { kind: "rain", km: 2, deg: 0, at: AT },
  { kind: "echo", km: 2, deg: 0, at: AT },
  { kind: "warning", event: "Tornado Warning", km: 0 },
  { kind: "warning", event: "Flash Flood Warning", km: 5 },
  { kind: "lightning", km: 8 },
  { kind: "snowfall", km: 12 },
  { kind: "gust", km: 12, gustMs: 25 },
  { kind: "cold", km: 12, tempC: -2 },
  { kind: "warm", km: 40, tempC: 26.7 },
  { kind: "people", n: 2, km: 9 },
  { kind: "no-storm", km: 100 },
  { kind: "earlier" },
  { kind: "far-radar", km: 220 },
  { kind: "no-radar" },
  { kind: "no-data" },
  { kind: "not-seen" },
  { kind: "no-snow" },
  { kind: "cleared" },
  { kind: "cleared", by: "moderator" },
];

describe("the info checker in words", () => {
  it("says what a report matches, with distance, direction and time", () => {
    const c = check("fits", ALL[1]!, ALL[7]!);
    expect(checkLabel(c)).toBe("Matches radar");
    expect(plain(checkReasons(c, en, us))).toEqual(["Rotation on radar 3 mi west about 10:40 PM", "Inside a warning: Tornado Warning"]);
    expect(plain(checkReasons(c, es, metric))[0]).toMatch(/^Rotación en el radar a 5 km al oeste, aprox\. 10:40 p\.\s?m\.$/);
    expect(plain(checkReasons(c, es, metric))[1]).toBe("Dentro de un aviso: Aviso de tornado");
    expect(plain(checkReasons(check("fits", ALL[2]!, ALL[3]!), en, us))).toEqual(["Hail up to 1.75 in on radar 3 mi west about 10:40 PM", "Hail on radar right here about 10:40 PM"]);
  });

  it("claims nothing about warnings or far-off radars outside the US", () => {
    for (const r of [{ kind: "no-radar" }, { kind: "not-seen" }] as CheckReason[]) expect(plain(checkReasons(check("unconfirmed", r), en, us))[0]).not.toMatch(/warning|\d/);
  });

  it("names the label after the strongest thing", () => {
    expect(checkLabel(check("fits", ALL[7]!))).toBe("Matches a warning");
    expect(checkLabel(check("fits", ALL[9]!))).toBe("Matches lightning data");
    expect(checkLabel(check("fits", ALL[14]!))).toBe("Others report it too");
    expect(checkLabel(check("fits", ALL[7]!, ALL[0]!))).toBe("Matches an NWS report");
    expect(BASES).toHaveLength(6);
  });

  it("is plain about what doesn't fit, and leaves room for the radar being wrong", () => {
    const c = check("misfit", ALL[15]!);
    expect(checkLabel(c)).toBe("Doesn't fit the radar");
    expect(plain(checkReasons(c, en, us))).toEqual(["No storm on radar within 62 mi, then or in the two hours before", "Radar can be wrong. If you see it too, confirm it."]);
    const warm = check("misfit", ALL[13]!);
    expect(checkLabel(warm)).toBe("Doesn't fit the temperature");
    expect(plain(checkReasons(warm, en, us))).toEqual(["80° at the coolest weather station around, 25 mi away", "Weather stations can be wrong. If you see it too, confirm it."]);
  });

  it("never calls anybody a liar, and says everything in both languages", () => {
    const labels: ReportCheck[] = [...ALL.map((r) => check("fits", r)), check("unconfirmed"), check("misfit", ALL[13]!), check("misfit", ALL[15]!)];
    for (const c of labels) {
      expect(checkLabel(c)).not.toMatch(/fake|false|hoax|lie/i);
      expect(es(checkLabel(c)), checkLabel(c)).not.toBe(checkLabel(c));
    }
    const english = checkReasons(check("misfit", ...ALL), en, us);
    const spanish = checkReasons(check("misfit", ...ALL), es, us);
    expect(english).toHaveLength(ALL.length + 1);
    english.forEach((line, i) => {
      expect(line).not.toMatch(/fake|false|hoax|\blie|[{}]/i);
      expect(spanish[i], line).not.toBe(line);
      expect(spanish[i]).not.toMatch(/[{}]/);
    });
  });
});
