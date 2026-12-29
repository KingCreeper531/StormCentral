import { afterEach, expect, it, vi } from "vitest";
import "../i18n/all";
import { baseRank, HAZARD_COLORS, readAlerts } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { UNIT_PRESETS } from "../weather/units";
import { checkWarnings, type EngineIO } from "./engine";
import file from "./told-first-checks.json";
import type { WatchConfig } from "./types";

const NOW = Date.parse(file.now);
const HOME = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
const CFG = { settings: { enabled: true, level: "all", watchCurrent: false, custom: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;

afterEach(() => void vi.useRealTimers());

it("every kind's rank is in the file for Android", () => {
  for (const event of [...Object.keys(HAZARD_COLORS), ...Object.keys(file.kinds)]) expect([event, file.kinds[event as keyof typeof file.kinds]]).toEqual([event, baseRank(event)]);
});

it.each(file.cases)("$name", async ({ listed, told }) => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const alerts: WeatherAlert[] = readAlerts(listed, NOW).alerts;
  const first: string[] = [];
  const kv = new Map<string, string>();
  await checkWarnings(CFG, {
    now: () => NOW,
    fetchAlerts: async () => alerts,
    kvGet: (k: string) => kv.get(k) ?? null,
    kvSet: (k: string, v: string) => void kv.set(k, v),
    notify: async (n: { title: string }) => (first.push(n.title.replace(/: Home$/, "")), true),
    replace: async () => {},
  } as unknown as EngineIO);
  expect(first).toEqual(told);
});
