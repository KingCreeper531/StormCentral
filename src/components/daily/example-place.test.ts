import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeAll, expect, it, vi } from "vitest";
import { preloadPart } from "@/hooks/use-part";
import { loadNeedsPlace } from "../shell/needs-place-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { useAlertsStore } from "@/store/alerts-store";
import { Doubt } from "./doubt";
import { QuietHero, QuietWords } from "./now";

// It loads only for whoever has notifications on.
beforeAll(() => preloadPart(loadNeedsPlace));

const place = vi.hoisted(() => ({ example: true }));
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => place.example }));

const T0 = Date.parse("2026-12-24T06:00:00Z") / 1000;
const NOW = (T0 + 12 * 3600) * 1000;
const time = Array.from({ length: 96 }, (_, i) => T0 + i * 3600);
const all = <T,>(v: T) => time.map(() => v);
const f = {
  mixed: true, timezone: "America/Chicago", fetchedAt: NOW,
  current: { temp: 20, feelsLike: 20, code: 0, windDir: null, windSpeed: 2, windGust: null, isDay: 1 },
  daily: { time: [0, 1, 2, 3].map((d) => T0 + d * 86_400), tMax: [24, 24, 24, 24], tMin: [9, 9, 9, 9], sunrise: [], sunset: [], precipSum: [0, 0, 0, 0], precipProbMax: [0, 0, 0, 0], precip: [] },
  hourly: { time, snowfall: all(0), temp: all(20), precip: all(0), precipProb: all(0), code: all(0), cloud: all(10), isDay: all(1) },
  minutely15: { time: [], precip: [] },
} as unknown as Forecast;
const heading = (part: typeof QuietWords, example: boolean, warned = false) => {
  place.example = example;
  const html = renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Doubt, { value: warned ? NOW + 3_600_000 : null }, createElement(part, { f, now: NOW }))));
  return { h1: /<h1[^>]*>(.*?)<\/h1>/.exec(html)![1]!.replace(/<[^>]+>/g, "").trim(), html };
};

it.each([["with the temperature", QuietHero], ["without it", QuietWords]] as const)("the largest words say it's an example until a place is chosen (%s)", (_, part) => {
  const example = heading(part, true);
  const own = heading(part, false);
  expect(example.h1).toBe("Example: Norman, OK");
  expect(own.h1).not.toContain("Norman");
  // The weather itself is still there, smaller.
  expect(own.h1.length).toBeGreaterThan(5);
  expect(example.html).toContain(own.h1.slice(0, 5));
  // But "dry and sunny" isn't said under a warning to act on.
  expect(heading(part, true, true).html).not.toContain(own.h1.slice(0, 5));
});

it.each([QuietHero, QuietWords])("says beside it that notifications need a place, when they're on and there's none", (part) => {
  const line = "Notifications need a place.";
  const alerts = useAlertsStore.getInitialState();
  const { settings } = alerts;
  expect(heading(part, true).html).not.toContain(line);
  Object.assign(alerts, { settings: { ...settings, enabled: true } });
  expect(heading(part, true).html).toMatch(/Notifications need a place\..*<button[^>]*>Where are you\?<\/button>/);
  expect(heading(part, false).html).not.toContain(line);
  // For a saved one they come.
  Object.assign(alerts, { places: [{ id: "a", name: "Tulsa, OK", lat: 36.15, lon: -95.99 }] });
  expect(heading(part, true).html).not.toContain(line);
  Object.assign(alerts, { settings, places: [] });
});
