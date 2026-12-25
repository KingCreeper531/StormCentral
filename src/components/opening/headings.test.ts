import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import "@/lib/i18n/all";
import { arrivingWords, describeWarning, passingWords, type Speaking } from "@/lib/opening";
import type { IncomingStorm, PassingStorm } from "@/lib/storm-eta";
import { hourIn } from "@/lib/weather/say-time";
import { quietHeading } from "@/lib/weather/sentences";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { fitHeadline, fitWords } from "./parts";

/** The headings' own font, bold: how wide each letter is, as a part of its size. */
const width = (() => {
  const f = readFileSync(path.resolve("node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf"));
  const table = Object.fromEntries(Array.from({ length: f.readUInt16BE(4) }, (_, i) => [f.toString("latin1", 12 + i * 16, 16 + i * 16), f.readUInt32BE(20 + i * 16)]));
  const [cmap, hmtx] = [table.cmap!, table.hmtx!];
  const wide = f.readUInt16BE(table.hhea! + 34);
  const sub = Array.from({ length: f.readUInt16BE(cmap + 2) }, (_, i) => cmap + f.readUInt32BE(cmap + 8 + i * 8)).find((at) => f.readUInt16BE(at) === 4)!;
  const n = f.readUInt16BE(sub + 6) / 2;
  const glyph = (c: number) => {
    for (let i = 0; i < n; i++) {
      if (c > f.readUInt16BE(sub + 14 + i * 2)) continue;
      const start = f.readUInt16BE(sub + 16 + n * 2 + i * 2);
      if (c < start) return 0;
      const at = sub + 16 + n * 6 + i * 2;
      const delta = f.readUInt16BE(sub + 16 + n * 4 + i * 2);
      const offset = f.readUInt16BE(at);
      const id = offset ? f.readUInt16BE(at + offset + (c - start) * 2) : c;
      return id && (id + delta) % 65536;
    }
    return 0;
  };
  // Drawn 0.03 em tighter than the font (TITLE in notes.tsx).
  return (text: string) => [...text].reduce((sum, c) => sum + f.readUInt16BE(hmtx + Math.min(glyph(c.replace(/\s/, " ").codePointAt(0)!), wide - 1) * 4) / f.readUInt16BE(table.head! + 18) - 0.03, 0);
})();

/** A 360-pixel phone less the padding, and the browser's text at twice its size. */
const BOX = 328;
const REM = 32;
/** The pixels a size in CSS comes to there. */
const pixels = (css: string) => {
  const sum = css.replace(/calc/g, "").replace(/([\d.]+)rem/g, (_, x) => `${+x * REM}`).replace(/([\d.]+)cqi/g, (_, x) => `${(+x * BOX) / 100}`).replace(/\b(min|max)\(/g, "Math.$1(");
  return new Function(`return ${sum}`)() as number;
};
/** The browser's letters stand a little wider than the font file says. */
const SLACK = 1.04;
/** How far the widest part that can't break reaches. */
const reach = (text: string, css: string, whole = "") => Math.max(...[whole, ...text.replace(whole, " ").split(/\s+/)].map(width)) * SLACK * pixels(css);

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-25T00:25:00Z");
const NORMAN = { name: "Norman, OK", lat: 35.2226, lon: -97.4395 };
const storm = { id: "TLX-A1", level: 4, distanceKm: 26, headingDeg: 45, speedKt: 40, maxHailIn: 1.25, maxDbz: 60, tvs: "TVS", meso: 8, radar: "TLX", stormId: "A1", lat: 35, lon: -97.7 };

describe("the large headings, on a small phone with its text at twice the size", () => {
  it("measures letters as the browser does", () => {
    // Chromium drew this one 349 px wide at that size.
    expect(width("9:17 PM CST") * SLACK * 59.6774).toBeGreaterThanOrEqual(349);
    expect(width("9:17 PM CST") * SLACK * 59.6774).toBeLessThan(356);
  });
  it("aren't cut off: the storm's, with a time and its zone", () => {
    for (const lang of ["en", "es"] as const)
      for (const timeZone of ["America/Chicago", "America/Anchorage", "Pacific/Honolulu", "America/St_Johns"])
        for (let min = 0; min < 24 * 60; min += 37) {
          const say: Speaking = { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: NOW + min * 60_000, timeZone };
          const at = say.now + 22 * 60_000;
          const words = [
            ...[4, 2, 1].map((level) => arrivingWords({ ...storm, level, maxHailIn: level === 1 ? 0 : 1.25, etaMin: 22, arrivesAt: at } as IncomingStorm, NORMAN, say)),
            passingWords({ ...storm, passesInMin: 22, passesAt: at, closestKm: 13, sideDeg: 225 } as PassingStorm, NORMAN, say),
          ];
          for (const { title } of words) {
            const time = hourIn(timeZone, at, say.t);
            expect(title).toContain(time);
            expect(reach(title, fitWords(title, 2.0625, time), time), title).toBeLessThanOrEqual(BOX);
            // Counted word by word it was up to 418 px wide.
            if (say.t.lang === "en" && time.length > 10) expect(reach(title, fitWords(title, 2.0625), time), title).toBeGreaterThan(BOX);
          }
        }
  });
  it("aren't cut off: the day's own words on Daily", () => {
    for (const lang of ["en", "es"] as const)
      for (const [code, pop] of [[95, 9], [95, 40], [66, 40], [71, 9], [73, 40], [1, 0], [3, 7]] as const)
        for (const noDry of [false, true])
          for (let hour = 0; hour < 24; hour += 3) {
            const at = Math.floor(NOW / HOUR) * HOUR + hour * HOUR;
            const n = Array.from({ length: 48 }, (_, i) => i);
            const f = {
              lat: 61.2, lon: -149.9, timezone: "America/Anchorage", fetchedAt: at, current: { time: at / 1000, temp: -23 }, minutely15: null,
              hourly: { time: n.map((i) => at / 1000 + i * 3600), temp: n.map((i) => -23 - (i % 20)), precip: n.map(() => 0), snowfall: n.map(() => 0), precipProb: n.map(() => pop), code: n.map(() => code), isDay: n.map(() => 1) },
              daily: { time: [], tMin: [], tMax: [], precipProbMax: [], code: [] },
            } as unknown as Forecast;
            const heading = quietHeading(f, { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: at, noDry })!;
            expect(heading).toBeTruthy();
            // A time and its zone are held together by no-break spaces.
            const words = heading.split(" ").reduce((a, b) => (width(a) > width(b) ? a : b));
            expect(reach(heading, fitWords(heading.replace(/[\u00a0\u202f]/g, "_"), 1.875), words), heading).toBeLessThanOrEqual(BOX);
          }
  });
  it("aren't cut off: what a warning asks people to do", () => {
    for (const lang of ["en", "es"] as const)
      for (const event of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Extreme Wind Warning", "Blizzard Warning", "Ice Storm Warning", "Hurricane Warning", "Storm Surge Warning", "Tsunami Warning", "Extreme Heat Warning", "Red Flag Warning", "Civil Emergency Message", "Evacuation Immediate", "Shelter In Place Warning", "Dust Storm Warning", "Snow Squall Warning"]) {
        const a = { id: event, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2026-12-25T00:00:00Z", effective: "2026-12-25T00:00:00Z", expires: "2026-12-25T01:00:00Z", ends: "2026-12-25T01:00:00Z", areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 100, motion: null, geometry: null } as unknown as WeatherAlert;
        const { action } = describeWarning(a, NORMAN, { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" }, { applies: true });
        expect(reach(action, fitHeadline(action, { max: 2.6875, twoLines: 2.125, min: 1.75 })), action).toBeLessThanOrEqual(BOX);
      }
  });
});
