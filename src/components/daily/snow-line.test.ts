import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { qk } from "@/hooks/queries";
import { preloadPart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { addWords, translator } from "@/lib/i18n/core";
import { DAILY } from "@/lib/i18n/es/daily";
import { RainChart } from "../charts/rain-chart";
import { NowBlock, NowLine } from "./now";
import { loadBeside, snowText } from "./snow-text";

const T0 = Date.parse("2026-12-24T06:00:00Z") / 1000;
const NOW = (T0 + 12 * 3600) * 1000;
const time = Array.from({ length: 96 }, (_, i) => T0 + i * 3600);
const days = [0, 1, 2, 3];
/** 7 inches tomorrow, and `today` cm in each hour of today. */
const forecast = (tomorrow: number, today = 0) =>
  ({
    mixed: true, timezone: "America/Chicago", fetchedAt: NOW,
    current: { temp: -5, feelsLike: -9, code: 3, windDir: null, windSpeed: 2, windGust: null, isDay: 1 },
    daily: { time: days.map((d) => T0 + d * 86_400), tMax: days.map(() => -2), tMin: days.map(() => -9), sunrise: [], sunset: [], precipSum: [], precipProbMax: [], precip: [] },
    hourly: { time, snowfall: time.map((t) => (t <= T0 + 86_400 ? today : t <= T0 + 2 * 86_400 ? (tomorrow * 2.54) / 24 : 0)), temp: [], precip: [], precipProb: [], code: [] },
    minutely15: { time: Array.from({ length: 13 }, (_, i) => NOW / 1000 + i * 900), precip: Array.from({ length: 13 }, () => 0.5) },
  }) as unknown as Forecast;
const warning = (inches: string) => ({ id: "w", event: "Winter Storm Warning", description: `* WHAT...Heavy snow. Total snow accumulations ${inches} inches.\n\n* WHERE...Here.`, sent: "2026-12-24T10:00:00Z", effective: "2026-12-24T10:00:00Z", expires: "2026-12-26T12:00:00Z", ends: "2026-12-26T12:00:00Z", tags: [], hazards: {}, geometry: null });
const show = (part: typeof NowLine | typeof NowBlock | typeof RainChart, f: Forecast, alerts: unknown[] | null = [], more: object = {}, now = NOW) => {
  const client = new QueryClient();
  if (alerts) client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: "", ...more });
  return renderToString(createElement(QueryClientProvider, { client }, createElement(part as typeof NowLine, { f, now })));
};

it("until the code is here that reads a winter warning's amount, ours doesn't stand beside it", async () => {
  expect(show(NowLine, forecast(7), [warning("6 to 10")])).not.toContain("of snow");
  expect(show(NowLine, forecast(7), [])).toContain("of snow tomorrow (2 to 10)");
  await preloadPart(loadBeside);
  expect(show(NowLine, forecast(7), [warning("6 to 10")])).toContain("of snow tomorrow<");
});

it.each([["phone", NowLine], ["wide", NowBlock]] as const)("the snow of tomorrow stands on a warning's first screen, unless the warning says otherwise (%s)", (_, part) => {
  expect(show(part, forecast(7))).toContain("of snow tomorrow");
  expect(show(part, forecast(7), [])).toContain("of snow tomorrow (2 to 10)");
  expect(show(part, forecast(7), [warning("6 to 10")])).toContain("of snow tomorrow<");
  expect(show(part, forecast(7), [warning("8 to 14")])).not.toContain("of snow");
  // Nobody knows its warnings: still being asked for, or they can't be loaded.
  expect(show(part, forecast(7), null)).not.toContain("of snow");
  // Only storm-based warnings could be had: a winter storm warning for the county may be missing.
  expect(show(part, forecast(7), [], { partial: true })).not.toContain("of snow");
  expect(show(part, forecast(0))).not.toContain("of snow");
});

it("after midnight tomorrow's snow has its weekday: it isn't the storm's outside", () => {
  const at = (hour: number) => show(NowLine, { ...forecast(7), fetchedAt: (T0 + hour * 3600) * 1000 }, [], {}, (T0 + hour * 3600) * 1000);
  expect(at(0.8)).toContain("of snow on Friday (2 to 10)");
  expect(at(7)).toContain("of snow tomorrow (2 to 10)");
});

it("the bars say that they're water when it snows, and only then", () => {
  expect(show(RainChart, forecast(0, 0.4))).toContain("of water every 15 min");
  expect(show(RainChart, forecast(0))).toMatch(/(Inches|mm) every 15 min/);
  // By an airport's word too, where the forecast has rain.
  const now = (code: number, falls = true) => show(RainChart, { ...forecast(0), current: { ...forecast(0).current, code, falls } });
  for (const code of [68, 69, 71, 75, 77, 85, 86]) expect(now(code), `${code}`).toContain("of water every 15 min");
  expect([now(61), now(66), now(80), now(95), now(71, false)].filter((x) => x.includes("of water"))).toEqual([]);
});

it("the likeliest amount first, in both languages and units", () => {
  addWords("es", DAILY);
  const [en, es] = [translator("en"), translator("es")];
  const { imperial, metric } = UNIT_PRESETS;
  const snow = (amount: number, from: number, to: number) => ({ day: 1, ahead: 1 as const, amount: amount * 2.54, from: from * 2.54, to: to * 2.54 });
  const say = (...of: Parameters<typeof snowText>) => snowText(...of).replaceAll("\u00a0", " ");
  expect(say(snow(7, 2.05, 10.2), en, imperial, "tomorrow")).toBe("About 7 in of snow tomorrow (2 to 10)");
  expect(say(snow(7, 2.05, 10.2), es, imperial, "mañana")).toBe("Unas 7 pulgadas de nieve mañana (de 2 a 10)");
  expect(say({ ...snow(7, 2.05, 10.2), named: true }, es, imperial, "mañana")).toBe("Unas 7 pulgadas de nieve mañana");
  expect(say({ ...snow(7, 2.05, 10.2), named: true }, en, imperial)).toBe("About 7 in of snow");
  expect(say(snow(2, 0.4, 3.9), en, imperial)).toBe("About 2 in of snow (up to 4)");
  expect(say(snow(1, 0.1, 2.7), es, imperial, "el viernes")).toBe("Alrededor de 1 pulgada de nieve el viernes (hasta 3)");
  expect(say(snow(7, 2.05, 10.2), en, metric)).toBe("About 18 cm of snow (5 to 26)");
  expect(say(snow(7, 2.05, 10.2), es, metric)).toBe("Unos 18 cm de nieve (de 5 a 26)");
});
