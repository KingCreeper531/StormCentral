import { expect, it } from "vitest";
import cases from "../../../android/app/src/test/resources/early-morning.json";
import type { Forecast } from "../api/open-meteo";
import "../i18n/all";
import { earlyMorning } from "./early-morning";
import { briefingText } from "./extras";

const DAY = Date.parse("2026-12-29T00:00:00Z") / 1000;
it("an evening's briefing knows what begins before 9 AM, by the same cases as Android", () => {
  for (const c of cases) {
    const now = DAY + (c.hour - c.offset) * 3600;
    // An hour's code stands at its end.
    const f = { utcOffsetSeconds: c.offset * 3600, hourly: { time: Array.from({ length: 19 }, (_, i) => now + i * 3600), code: [3, ...c.code], precipProb: [2, ...c.pop] } } as unknown as Forecast;
    const early = earlyMorning(f, (now + 1200) * 1000);
    expect(early && [early.what, (early.at / 1000 - DAY + c.offset * 3600) / 3600 - 24], JSON.stringify(c)).toEqual(c.is);
  }
});

it("says it in place of \"No rain or snow expected\", in both languages, and nothing of it in the morning", () => {
  const at = (hour: number) => DAY + (hour + 6) * 3600;
  const n = Array.from({ length: 72 }, (_, i) => i);
  const ice = n.map((i) => i > 27 && i <= 32);
  const f = { utcOffsetSeconds: -21_600, lat: 41.9, lon: -87.7, us: true, mixed: true, timezone: "America/Chicago", fetchedAt: at(20) * 1000, current: { temp: -1 }, hourly: { time: n.map((i) => at(i)), code: ice.map((x) => (x ? 66 : 3)), precipProb: ice.map((x) => (x ? 90 : 2)), precip: ice.map((x) => (x ? 1 : 0)), snowfall: n.map(() => 0), temp: n.map(() => -1) }, daily: { time: [0, 1, 2].map((d) => at(d * 24)), code: [3, 66, 3], tMax: [1, 1, 1], tMin: [-2, -2, -2], precipProbMax: [2, 98, 2], precipSum: [0, 5, 0], gustMax: [5, 5, 5], uvMax: [1, 1, 1] } } as unknown as Forecast;
  const said = (hour: number, lang: "en" | "es" = "en", clock?: "24") => briefingText(f, { settings: {}, units: { temp: "F", wind: "mph" }, lang, clock } as never, at(hour) * 1000).replace(/\s/g, " ");
  expect(said(20)).toBe("Overcast. High 34°, low 28°. Freezing rain from 3 AM.");
  expect(said(20, "en", "24")).toMatch(/Freezing rain from 03:00\.$/);
  expect(said(20, "es")).toMatch(/Lluvia helada desde las 3 a\. m\.$/);
  expect(said(7)).toMatch(/No rain or snow expected\.$/);
});
